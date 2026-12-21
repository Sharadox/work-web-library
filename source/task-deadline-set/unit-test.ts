import { setTaskDeadline } from "@sharadox/work-web-library/task-deadline-set";
import { sql } from "kysely";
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

const deadline = async (taskId: string) =>
  (
    await memory.database
      .selectFrom("task_deadline")
      .select(sql<string>`to_char(due_on, 'YYYY-MM-DD')`.as("due_on"))
      .where("task_id", "=", taskId)
      .executeTakeFirst()
  )?.due_on ?? null;

test("sets, changes and removes a task's deadline", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  await setTaskDeadline(database, { taskId: cuttingId, dueOn: "2027-01-20" });
  await setTaskDeadline(database, { taskId: cuttingId, dueOn: "2027-01-22" });
  expect(await deadline(cuttingId)).toBe("2027-01-22");
  await setTaskDeadline(database, { taskId: cuttingId, dueOn: null });
  expect(await deadline(cuttingId)).toBeNull();
});

test("refuses a wrong date or a missing task", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  await expect(setTaskDeadline(database, { taskId: cuttingId, dueOn: "tomorrow" })).rejects.toThrow("date-invalid");
  await expect(setTaskDeadline(database, { taskId: MISSING, dueOn: null })).rejects.toThrow("task-missing");
});
