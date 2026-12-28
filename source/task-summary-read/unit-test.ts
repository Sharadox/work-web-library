import { afterAll, beforeAll, expect, test } from "vitest";
import { readTaskSummaries } from "@sharadox/work-web-library/task-summary-read";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import {
  createTestSofaJob,
  seedTaskConfiguration,
  TEST_FEED_OPTIONS,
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

test("reads the tasks given in their order, leaving out those that aren't there", async () => {
  const { cuttingId, sewingId } = await createTestSofaJob(memory.database, configuration);
  const missing = "01900000-0000-7000-8000-000000000000";
  const tasks = await readTaskSummaries(memory.database, [sewingId, missing, cuttingId], TEST_FEED_OPTIONS);
  expect(tasks.map((task) => [task.id, task.state, task.requiredTaskIds])).toEqual([
    [sewingId, "blocked", [cuttingId]],
    [cuttingId, "ready", []],
  ]);
  expect(await readTaskSummaries(memory.database, [], TEST_FEED_OPTIONS)).toEqual([]);
});
