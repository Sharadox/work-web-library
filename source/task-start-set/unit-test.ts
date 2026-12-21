import { setTaskStart } from "@sharadox/work-web-library/task-start-set";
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

test("sets, changes and removes a task's start: scheduled until then", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  await setTaskStart(database, { taskId: cuttingId, startsOn: "2027-01-05" });
  await setTaskStart(database, { taskId: cuttingId, startsOn: "2027-01-08" });
  expect((await readTaskStates(database, [cuttingId], OPTIONS)).get(cuttingId)).toMatchObject({
    state: "scheduled",
    availableOn: "2027-01-08",
  });
  await setTaskStart(database, { taskId: cuttingId, startsOn: null });
  expect((await readTaskStates(database, [cuttingId], OPTIONS)).get(cuttingId)!.state).toBe("ready");
});

test("refuses a wrong date or a missing task", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  await expect(setTaskStart(database, { taskId: cuttingId, startsOn: "2027-13-01" })).rejects.toThrow("date-invalid");
  await expect(setTaskStart(database, { taskId: MISSING, startsOn: "2027-01-05" })).rejects.toThrow("task-missing");
});
