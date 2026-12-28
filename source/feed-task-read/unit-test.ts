import { readFeedTasks } from "@sharadox/work-web-library/feed-task-read";
import { createTask } from "@sharadox/work-web-library/task-create";
import { createJobTasks } from "@sharadox/work-web-library/job-task-create";
import { startTask } from "@sharadox/work-web-library/task-start";
import { holdTask } from "@sharadox/work-web-library/task-hold";
import { acceptTestJob, createTestJob } from "@sharadox/work-web-library/test-fixture/task";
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

test("reads every open task of the jobs not canceled, as the feed and the estimate take them", async () => {
  const { database } = memory;
  const acceptedAt = new Date("2026-12-10T10:00:00Z");
  const { jobId, itemId, cuttingId, sewingId, upholsteryId } = await createTestSofaJob(database, configuration, {
    acceptedAt,
    number: "J-FEED-0001",
  });
  const [delivery] = await createJobTasks(database, jobId);
  const accountId = await memory.createAccount();
  const helperId = await memory.createAccount();
  await runSql(
    database,
    sql`insert into task_assignee (task_id, account_id) values (${cuttingId}, ${helperId})`,
    sql`insert into job_deadline (job_id, due_on) values (${jobId}, '2027-01-29')`,
    sql`insert into job_priority (job_id, value) values (${jobId}, 2)`,
    sql`insert into task_priority (task_id, value) values (${cuttingId}, -1)`,
    sql`insert into task_assignee (task_id, account_id) values (${cuttingId}, ${accountId})`,
  );
  await startTask(database, { taskId: cuttingId }, OPTIONS);
  const canceled = await createTestSofaJob(database, configuration);
  await runSql(database, sql`insert into job_canceled (job_id, reason_text) values (${canceled.jobId}, 'Gone.')`);

  const tasks = await readFeedTasks(database, OPTIONS);
  const byId = new Map(tasks.map((task) => [task.id, task]));
  expect(byId.has(canceled.cuttingId)).toBe(false);
  expect(byId.get(cuttingId)).toEqual({
    id: cuttingId,
    jobId,
    jobNumber: "J-FEED-0001",
    clientId: expect.any(String),
    itemId,
    itemPosition: 0,
    position: 0,
    taskTypeId: configuration.cuttingTypeId,
    roleIds: [configuration.sewerRoleId],
    assigneeIds: [helperId, accountId],
    state: "started",
    jobPriority: 2,
    taskPriority: -1,
    deadline: "2027-01-21",
    acceptedAt,
    sentAt: null,
    jobCreatedAt: expect.any(Date),
    availableOn: null,
    blockers: [],
    beforeAcceptance: false,
    jobAccepted: true,
    requiredTaskIds: [],
    durationMinutes: 240,
    materialExpectedOn: null,
    appointmentOn: null,
  });
  expect(byId.get(sewingId)).toMatchObject({ state: "blocked", deadline: "2027-01-25", requiredTaskIds: [cuttingId] });
  expect(byId.get(upholsteryId)).toMatchObject({ deadline: "2027-01-28", durationMinutes: 1440 });
  expect(byId.get(delivery!)).toMatchObject({
    itemId: null,
    itemPosition: null,
    requiredTaskIds: [cuttingId, sewingId, upholsteryId],
    deadline: "2027-01-29",
    state: "blocked",
  });
});

test("a task before acceptance, with the open quotation's sending time; holds, starts and outside facts", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  const measuring = await createTask(database, { jobId, taskTypeId: configuration.measuringTypeId });
  const installing = await createTask(database, { jobId, taskTypeId: configuration.installationTypeId });
  await holdTask(database, { taskId: installing, reason: "Later." }, OPTIONS);
  let [task] = (await readFeedTasks(database, OPTIONS)).filter((each) => each.id === measuring);
  expect(task).toMatchObject({ beforeAcceptance: true, jobAccepted: false, acceptedAt: null, sentAt: null });
  await acceptTestJob(database, jobId, { accepted: false, sentAt: new Date("2026-12-20T10:00:00Z") });
  await runSql(database, sql`insert into job_start (job_id, starts_on) values (${jobId}, '2027-01-05')`);
  const options = {
    ...OPTIONS,
    readOutsideBlockers: async () =>
      new Map([
        [
          measuring,
          [
            { kind: "material" as const, subjectId: null, expectedOn: "2027-01-08" },
            { kind: "material" as const, subjectId: null, expectedOn: "2027-01-06" },
          ],
        ],
        [
          installing,
          [
            { kind: "material" as const, subjectId: null, expectedOn: "2027-01-08" },
            { kind: "material" as const, subjectId: null, expectedOn: null },
          ],
        ],
      ]),
    readOutsideDates: async () => new Map([[measuring, "2027-01-07"]]),
  };
  const tasks = await readFeedTasks(database, options);
  task = tasks.find((each) => each.id === measuring);
  expect(task).toMatchObject({
    sentAt: new Date("2026-12-20T10:00:00Z"),
    availableOn: "2027-01-07",
    appointmentOn: "2027-01-07",
    state: "blocked",
    materialExpectedOn: "2027-01-08",
    durationMinutes: 60,
  });
  const { rows } = await sql<{
    id: string;
  }>`insert into task_type (identifier) values ('roleless') returning id`.execute(database);
  const roleless = await createTask(database, { jobId, taskTypeId: rows[0]!.id });
  expect((await readFeedTasks(database, OPTIONS)).find((each) => each.id === roleless)!.roleIds).toEqual([]);
  expect(tasks.find((each) => each.id === installing)).toMatchObject({
    state: "on-hold",
    materialExpectedOn: "unknown",
    durationMinutes: 0,
  });
});

test("a canceled item's tasks aren't in it; no open task, nothing", async () => {
  const fresh = await createTestWorkDatabase();
  try {
    expect(await readFeedTasks(fresh.database, OPTIONS)).toEqual([]);
    const own = await seedTaskConfiguration(fresh);
    const { itemId } = await createTestSofaJob(fresh.database, own);
    await runSql(fresh.database, sql`insert into item_canceled (item_id) values (${itemId})`);
    expect(await readFeedTasks(fresh.database, OPTIONS)).toEqual([]);
  } finally {
    await fresh.close();
  }
});

test("a later declined quotation leaves the open one's time", async () => {
  const { database } = memory;
  const { jobId, cuttingId } = await createTestSofaJob(database, configuration, { accepted: false });
  const declined = await acceptTestJob(database, jobId, { accepted: false, sentAt: new Date("2026-12-01T00:00:00Z") });
  await runSql(database, sql`insert into quotation_declined (quotation_id) values (${declined})`);
  await acceptTestJob(database, jobId, { accepted: false, sentAt: new Date("2026-11-01T00:00:00Z") });
  const [task] = (await readFeedTasks(database, OPTIONS)).filter((each) => each.id === cuttingId);
  expect(task!.sentAt).toEqual(new Date("2026-11-01T00:00:00Z"));
});
