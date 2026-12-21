import { setTaskPriority } from "@sharadox/work-web-library/task-priority-set";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import {
  createTestSofaJob,
  seedTaskConfiguration,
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

const priority = async (taskId: string) =>
  (await memory.database.selectFrom("task_priority").select("value").where("task_id", "=", taskId).executeTakeFirst())
    ?.value ?? null;

test("sets, changes and removes a task's priority", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  await setTaskPriority(database, { taskId: cuttingId, value: 2 });
  expect(await priority(cuttingId)).toBe(2);
  await setTaskPriority(database, { taskId: cuttingId, value: -1 });
  expect(await priority(cuttingId)).toBe(-1);
  await setTaskPriority(database, { taskId: cuttingId, value: null });
  expect(await priority(cuttingId)).toBeNull();
  await setTaskPriority(database, { taskId: cuttingId, value: null });
});

test("refuses a priority that isn't a whole number, or a missing task", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  await expect(setTaskPriority(database, { taskId: cuttingId, value: 0.5 })).rejects.toThrow("priority-invalid");
  await expect(setTaskPriority(database, { taskId: MISSING, value: 1 })).rejects.toThrow("task-missing");
  await expect(setTaskPriority(database, { taskId: MISSING, value: null })).rejects.toThrow("task-missing");
});
