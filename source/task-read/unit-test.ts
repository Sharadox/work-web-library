import { finishTask } from "@sharadox/work-web-library/task-finish";
import { holdTask } from "@sharadox/work-web-library/task-hold";
import { reopenTask } from "@sharadox/work-web-library/task-reopen";
import { cancelTask } from "@sharadox/work-web-library/task-cancel";
import { addTaskNote } from "@sharadox/work-web-library/task-note-add";
import { readTask } from "@sharadox/work-web-library/task-read";
import { createJobTasks } from "@sharadox/work-web-library/job-task-create";
import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import {
  createTestSofaJob,
  runSql,
  seedTaskConfiguration,
  TEST_FEED_OPTIONS as OPTIONS,
  type TaskConfiguration,
} from "@sharadox/work-web-library/test-fixture/task";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
let configuration: TaskConfiguration;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  configuration = await seedTaskConfiguration(memory);
});
afterAll(() => memory.close());

const MISSING = "01900000-0000-7000-8000-000000000000";

test("reads a task with its state, dates, priority, assignees, notes and facts", async () => {
  const { database } = memory;
  const { jobId, itemId, cuttingId, sewingId } = await createTestSofaJob(database, configuration);
  const accountId = await memory.createAccount();
  await runSql(
    database,
    sql`insert into task_start (task_id, starts_on) values (${sewingId}, '2027-01-05')`,
    sql`insert into task_deadline (task_id, due_on) values (${sewingId}, '2027-01-20')`,
    sql`insert into task_priority (task_id, value) values (${sewingId}, -2)`,
    sql`insert into task_assignee (task_id, account_id) values (${sewingId}, ${accountId})`,
  );
  const noteId = await addTaskNote(database, { taskId: sewingId, text: "Blue thread." });
  await holdTask(database, { taskId: sewingId, reason: "Waiting for thread." }, OPTIONS);
  const task = (await readTask(database, sewingId, OPTIONS))!;
  expect(task).toMatchObject({
    id: sewingId,
    jobId,
    itemId,
    taskTypeId: configuration.sewingTypeId,
    position: 1,
    afterItems: false,
    state: "on-hold",
    blockers: [{ kind: "dependency", subjectId: cuttingId, expectedOn: null }],
    availableOn: "2027-01-05",
    startOn: "2027-01-05",
    deadline: "2027-01-20",
    priority: -2,
    assigneeIds: [accountId],
    requiredTaskIds: [cuttingId],
    templateId: configuration.sewingTemplateId,
    jobTemplateId: null,
    started: null,
    finished: null,
    canceled: null,
    reopened: [],
  });
  expect(task.hold).toMatchObject({ reason: "Waiting for thread.", by: null });
  expect(task.hold!.at).toBeInstanceOf(Date);
  expect(task.notes).toMatchObject([{ id: noteId, text: "Blue thread.", createdBy: null }]);
  expect(task.createdAt).toBeInstanceOf(Date);

  await finishTask(database, { taskId: cuttingId }, OPTIONS);
  await reopenTask(database, { taskId: cuttingId, reason: "Redo." }, OPTIONS);
  const reopened = (await readTask(database, cuttingId, OPTIONS))!;
  expect(reopened.started!.at).toBeInstanceOf(Date);
  expect(reopened.finished).toBeNull();
  expect(reopened.reopened).toMatchObject([{ reason: "Redo.", by: null }]);
  expect(reopened.priority).toBeNull();
  await finishTask(database, { taskId: cuttingId }, OPTIONS);
  expect((await readTask(database, cuttingId, OPTIONS))!.finished!.at).toBeInstanceOf(Date);
  await cancelTask(database, { taskId: sewingId }, OPTIONS);
  expect((await readTask(database, sewingId, OPTIONS))!.canceled!.at).toBeInstanceOf(Date);
});

test("reads a job task made from a template", async () => {
  const { database } = memory;
  const { jobId } = await createTestSofaJob(database, configuration);
  const created = await createJobTasks(database, jobId);
  const delivery = (await readTask(database, created.at(-1)!, OPTIONS))!;
  expect(delivery).toMatchObject({
    itemId: null,
    afterItems: true,
    templateId: null,
    jobTemplateId: configuration.deliveryTemplateId,
    state: "blocked",
  });
});

test("a task that isn't there is null", async () => {
  expect(await readTask(memory.database, MISSING, OPTIONS)).toBeNull();
});
