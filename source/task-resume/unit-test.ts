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

test("resumes a task on hold, and refuses one that isn't", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  await expect(resumeTask(database, { taskId: cuttingId }, OPTIONS)).rejects.toThrow("task-not-on-hold");
  await holdTask(database, { taskId: cuttingId, reason: "Client away." }, OPTIONS);
  await resumeTask(database, { taskId: cuttingId }, OPTIONS);
  expect((await readTaskStates(database, [cuttingId], OPTIONS)).get(cuttingId)!.state).toBe("ready");
  await expect(resumeTask(database, { taskId: MISSING }, OPTIONS)).rejects.toThrow("task-missing");
});
