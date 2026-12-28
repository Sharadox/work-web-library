import { createTask } from "@sharadox/work-web-library/task-create";
import { readTask } from "@sharadox/work-web-library/task-read";
import { createTestJob } from "@sharadox/work-web-library/test-fixture/task";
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

test("adds a task to an item, after its others, with a note", async () => {
  const { database } = memory;
  const { itemId, jobId } = await createTestSofaJob(database, configuration);
  const taskId = await createTask(database, {
    itemId,
    taskTypeId: configuration.sewingTypeId,
    note: " Double seam. ",
  });
  const task = (await readTask(database, taskId, OPTIONS))!;
  expect(task).toMatchObject({ jobId, itemId, taskTypeId: configuration.sewingTypeId, position: 3, state: "ready" });
  expect(task.notes.map((note) => note.text)).toEqual(["Double seam."]);
});

test("adds a task to a job at a given position, or first among none", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  const first = await createTask(database, { jobId, taskTypeId: configuration.measuringTypeId });
  const second = await createTask(database, { jobId, taskTypeId: configuration.deliveryTypeId, position: 7 });
  expect((await readTask(database, first, OPTIONS))!).toMatchObject({ jobId, itemId: null, position: 0 });
  expect((await readTask(database, second, OPTIONS))!.position).toBe(7);
});

test("refuses a wrong target, type, position or note", async () => {
  const { database } = memory;
  const { itemId, jobId } = await createTestSofaJob(database, configuration);
  const typeId = configuration.sewingTypeId;
  await expect(createTask(database, { itemId, jobId, taskTypeId: typeId } as never)).rejects.toThrow(
    "task-target-invalid",
  );
  await expect(createTask(database, { taskTypeId: typeId } as never)).rejects.toThrow("task-target-invalid");
  await expect(createTask(database, { itemId: MISSING, taskTypeId: typeId })).rejects.toThrow("item-missing");
  await expect(createTask(database, { jobId: MISSING, taskTypeId: typeId })).rejects.toThrow("job-missing");
  await expect(createTask(database, { jobId, taskTypeId: MISSING })).rejects.toThrow("task-type-missing");
  await expect(createTask(database, { jobId, taskTypeId: typeId, position: -1 })).rejects.toThrow("position-invalid");
  await expect(createTask(database, { jobId, taskTypeId: typeId, note: " " })).rejects.toThrow("note-invalid");
  await runSql(database, sql`insert into item_canceled (item_id) values (${itemId})`);
  await expect(createTask(database, { itemId, taskTypeId: typeId })).rejects.toThrow("item-canceled");
  await runSql(database, sql`insert into job_canceled (job_id, reason_text) values (${jobId}, 'Gone.')`);
  await expect(createTask(database, { jobId, taskTypeId: typeId })).rejects.toThrow("job-canceled");
});
