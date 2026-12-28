import { finishTask } from "@sharadox/work-web-library/task-finish";
import { reopenTask } from "@sharadox/work-web-library/task-reopen";
import { readTaskStates } from "@sharadox/work-web-library/task-state-read";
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

test("reopens a finished task with its reason: started again, open again", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  await expect(reopenTask(database, { taskId: cuttingId, reason: "Redo." }, OPTIONS)).rejects.toThrow(
    "task-not-finished",
  );
  await finishTask(database, { taskId: cuttingId }, OPTIONS);
  await expect(reopenTask(database, { taskId: cuttingId, reason: "" }, OPTIONS)).rejects.toThrow("reason-invalid");
  await reopenTask(database, { taskId: cuttingId, reason: " Cut too short. " }, OPTIONS);
  expect((await readTaskStates(database, [cuttingId], OPTIONS)).get(cuttingId)!.state).toBe("started");
  const reopened = await database
    .selectFrom("task_reopened")
    .select("reason_text")
    .where("task_id", "=", cuttingId)
    .execute();
  expect(reopened).toEqual([{ reason_text: "Cut too short." }]);
  const open = await database.selectFrom("task_open").select("id").where("task_id", "=", cuttingId).execute();
  expect(open).toHaveLength(1);
  await expect(reopenTask(database, { taskId: MISSING, reason: "Redo." }, OPTIONS)).rejects.toThrow("task-missing");
});
