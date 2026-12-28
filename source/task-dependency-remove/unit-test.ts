import { addTaskDependency } from "@sharadox/work-web-library/task-dependency-add";
import { removeTaskDependency } from "@sharadox/work-web-library/task-dependency-remove";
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

test("removing a dependency unblocks the task; one not there changes nothing", async () => {
  const { database } = memory;
  const { cuttingId, sewingId, upholsteryId } = await createTestSofaJob(database, configuration);
  await removeTaskDependency(database, { taskId: sewingId, requiredTaskId: cuttingId });
  expect((await readTaskStates(database, [sewingId], OPTIONS)).get(sewingId)!.state).toBe("ready");
  await removeTaskDependency(database, { taskId: sewingId, requiredTaskId: upholsteryId });
  await addTaskDependency(database, { taskId: sewingId, requiredTaskId: cuttingId });
  expect((await readTaskStates(database, [sewingId], OPTIONS)).get(sewingId)!.state).toBe("blocked");
  await expect(removeTaskDependency(database, { taskId: MISSING, requiredTaskId: cuttingId })).rejects.toThrow(
    "task-missing",
  );
});
