import { listTasks } from "@sharadox/work-web-library/task-list";
import { createJobTasks } from "@sharadox/work-web-library/job-task-create";
import { createTestItem } from "@sharadox/work-web-library/test-fixture/task";
import { createItemTasks } from "@sharadox/work-web-library/item-task-create";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import {
  createTestSofaJob,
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

test("lists a job's tasks: the items' in their order, then the job's", async () => {
  const { database } = memory;
  const { jobId, itemId, cuttingId, sewingId, upholsteryId } = await createTestSofaJob(database, configuration);
  const second = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId, position: 1 });
  const secondTasks = await createItemTasks(database, second);
  const [delivery] = await createJobTasks(database, jobId);
  const tasks = await listTasks(database, { jobId }, OPTIONS);
  expect(tasks.map((task) => task.id)).toEqual([cuttingId, sewingId, upholsteryId, ...secondTasks, delivery]);
  expect(tasks.map((task) => task.state)).toEqual([
    "ready",
    "blocked",
    "blocked",
    "ready",
    "blocked",
    "blocked",
    "blocked",
  ]);
  const itemTasks = await listTasks(database, { itemId }, OPTIONS);
  expect(itemTasks.map((task) => task.id)).toEqual([cuttingId, sewingId, upholsteryId]);
});

test("refuses a job or item that isn't there", async () => {
  await expect(listTasks(memory.database, { jobId: MISSING }, OPTIONS)).rejects.toThrow("job-missing");
  await expect(listTasks(memory.database, { itemId: MISSING }, OPTIONS)).rejects.toThrow("item-missing");
  await expect(listTasks(memory.database, {} as never, OPTIONS)).rejects.toThrow("task-target-invalid");
});
