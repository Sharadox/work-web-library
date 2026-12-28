import { assignTask } from "@sharadox/work-web-library/task-assign";
import { unassignTask } from "@sharadox/work-web-library/task-unassign";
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

test("unassigning someone not assigned changes nothing; a missing task is refused", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  const [first, second] = [await memory.createAccount(), await memory.createAccount()];
  await assignTask(database, { taskId: cuttingId, accountId: first });
  await unassignTask(database, { taskId: cuttingId, accountId: second });
  const rows = await database
    .selectFrom("task_assignee")
    .select("account_id")
    .where("task_id", "=", cuttingId)
    .execute();
  expect(rows).toEqual([{ account_id: first }]);
  await expect(unassignTask(database, { taskId: MISSING, accountId: first })).rejects.toThrow("task-missing");
});
