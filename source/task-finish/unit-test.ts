import { finishTask } from "@sharadox/work-web-library/task-finish";
import { createJobTasks } from "@sharadox/work-web-library/job-task-create";
import { startTask } from "@sharadox/work-web-library/task-start";
import { createTestItem, createTestJob, acceptTestJob } from "@sharadox/work-web-library/test-fixture/task";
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

const delivered = async (jobId: string) =>
  (await memory.database.selectFrom("job_delivered").select("id").where("job_id", "=", jobId).execute()).length;

test("finishes a started task, and a ready one (which starts it too)", async () => {
  const { database } = memory;
  const { cuttingId, sewingId } = await createTestSofaJob(database, configuration);
  expect(await finishTask(database, { taskId: cuttingId }, OPTIONS)).toEqual({ jobDelivered: false });
  await startTask(database, { taskId: sewingId }, OPTIONS);
  await finishTask(database, { taskId: sewingId }, OPTIONS);
  const states = await readTaskStates(database, [cuttingId, sewingId], OPTIONS);
  expect([states.get(cuttingId)!.state, states.get(sewingId)!.state]).toEqual(["finished", "finished"]);
  await expect(finishTask(database, { taskId: cuttingId }, OPTIONS)).rejects.toThrow("task-finished");
  await expect(finishTask(database, { taskId: MISSING }, OPTIONS)).rejects.toThrow("task-missing");
});

test("delivers the job when its items are done and it has no job task", async () => {
  const { database } = memory;
  const { jobId, cuttingId, sewingId, upholsteryId } = await createTestSofaJob(database, configuration);
  await finishTask(database, { taskId: cuttingId }, OPTIONS);
  await finishTask(database, { taskId: sewingId }, OPTIONS);
  expect(await delivered(jobId)).toBe(0);
  expect(await finishTask(database, { taskId: upholsteryId }, OPTIONS)).toEqual({ jobDelivered: true });
  expect(await delivered(jobId)).toBe(1);
});

test("delivers the job when every job task is finished", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  await createTestItem(database, { jobId, itemTypeId: configuration.plainTypeId });
  await acceptTestJob(database, jobId);
  const [delivery, installation] = await createJobTasks(database, jobId, { optionalKeys: ["installation"] });
  await finishTask(database, { taskId: delivery! }, OPTIONS);
  expect(await delivered(jobId)).toBe(0);
  await finishTask(database, { taskId: installation! }, OPTIONS);
  expect(await delivered(jobId)).toBe(1);
});

test("never delivers a job not accepted", async () => {
  const { database } = memory;
  const { jobId, cuttingId, sewingId, upholsteryId } = await createTestSofaJob(database, configuration, {
    accepted: false,
  });
  for (const taskId of [cuttingId, sewingId, upholsteryId]) await finishTask(database, { taskId }, OPTIONS);
  expect(await delivered(jobId)).toBe(0);
});
