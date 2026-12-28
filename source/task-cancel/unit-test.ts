import { cancelTask } from "@sharadox/work-web-library/task-cancel";
import { finishTask } from "@sharadox/work-web-library/task-finish";
import { holdTask } from "@sharadox/work-web-library/task-hold";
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

test("cancels an open task, on hold included, and never a finished one", async () => {
  const { database } = memory;
  const { cuttingId, sewingId } = await createTestSofaJob(database, configuration);
  await holdTask(database, { taskId: sewingId, reason: "Waiting." }, OPTIONS);
  expect(await cancelTask(database, { taskId: sewingId }, OPTIONS)).toEqual({ jobDelivered: false });
  expect((await readTaskStates(database, [sewingId], OPTIONS)).get(sewingId)!.state).toBe("canceled");
  expect(await database.selectFrom("task_hold").select("id").where("task_id", "=", sewingId).execute()).toEqual([]);
  await expect(cancelTask(database, { taskId: sewingId }, OPTIONS)).rejects.toThrow("task-canceled");
  await finishTask(database, { taskId: cuttingId }, OPTIONS);
  await expect(cancelTask(database, { taskId: cuttingId }, OPTIONS)).rejects.toThrow("task-finished");
  await expect(cancelTask(database, { taskId: MISSING }, OPTIONS)).rejects.toThrow("task-missing");
});

test("canceling the last open task of a finished job delivers it", async () => {
  const { database } = memory;
  const { jobId, cuttingId, sewingId, upholsteryId } = await createTestSofaJob(database, configuration);
  await finishTask(database, { taskId: cuttingId }, OPTIONS);
  await finishTask(database, { taskId: sewingId }, OPTIONS);
  expect(await cancelTask(database, { taskId: upholsteryId }, OPTIONS)).toEqual({ jobDelivered: true });
  expect(await database.selectFrom("job_delivered").select("id").where("job_id", "=", jobId).execute()).toHaveLength(1);
});
