import { holdTask } from "@sharadox/work-web-library/task-hold";
import { resumeTask } from "@sharadox/work-web-library/task-resume";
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

test("holds an open task with its reason, and refuses one on hold or without a reason", async () => {
  const { database } = memory;
  const { sewingId } = await createTestSofaJob(database, configuration);
  await expect(holdTask(database, { taskId: sewingId, reason: "  " }, OPTIONS)).rejects.toThrow("reason-invalid");
  await holdTask(database, { taskId: sewingId, reason: " Fabric late. " }, OPTIONS);
  expect((await readTaskStates(database, [sewingId], OPTIONS)).get(sewingId)!.state).toBe("on-hold");
  const hold = await database.selectFrom("task_hold").select("reason_text").where("task_id", "=", sewingId).execute();
  expect(hold).toEqual([{ reason_text: "Fabric late." }]);
  await expect(holdTask(database, { taskId: sewingId, reason: "Again." }, OPTIONS)).rejects.toThrow("task-on-hold");
  await expect(holdTask(database, { taskId: MISSING, reason: "Again." }, OPTIONS)).rejects.toThrow("task-missing");
  await resumeTask(database, { taskId: sewingId }, OPTIONS);
  expect((await readTaskStates(database, [sewingId], OPTIONS)).get(sewingId)!.state).toBe("blocked");
});
