import { addTaskDependency } from "@sharadox/work-web-library/task-dependency-add";
import { removeTaskDependency } from "@sharadox/work-web-library/task-dependency-remove";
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

const required = (taskId: string) =>
  memory.database.selectFrom("task_dependency").select("required_task_id").where("task_id", "=", taskId).execute();

test("adds a dependency once and removes it", async () => {
  const { database } = memory;
  const { cuttingId, upholsteryId } = await createTestSofaJob(database, configuration);
  await addTaskDependency(database, { taskId: upholsteryId, requiredTaskId: cuttingId });
  await addTaskDependency(database, { taskId: upholsteryId, requiredTaskId: cuttingId });
  expect((await required(upholsteryId)).map((row) => row.required_task_id).sort()).toHaveLength(2);
  await removeTaskDependency(database, { taskId: upholsteryId, requiredTaskId: cuttingId });
  await removeTaskDependency(database, { taskId: upholsteryId, requiredTaskId: cuttingId });
  expect(await required(upholsteryId)).toHaveLength(1);
});

test("refuses a loop, another job's task or a missing task", async () => {
  const { database } = memory;
  const { cuttingId, upholsteryId } = await createTestSofaJob(database, configuration);
  const other = await createTestSofaJob(database, configuration);
  await expect(addTaskDependency(database, { taskId: cuttingId, requiredTaskId: upholsteryId })).rejects.toThrow(
    "dependency-loop",
  );
  await expect(addTaskDependency(database, { taskId: cuttingId, requiredTaskId: cuttingId })).rejects.toThrow(
    "dependency-loop",
  );
  await expect(
    addTaskDependency(database, { taskId: cuttingId, requiredTaskId: other.cuttingId }),
  ).rejects.toMatchObject({ reason: "dependency-other-job" });
  await expect(addTaskDependency(database, { taskId: cuttingId, requiredTaskId: MISSING })).rejects.toThrow(
    "task-missing",
  );
  await expect(addTaskDependency(database, { taskId: "not an id", requiredTaskId: cuttingId })).rejects.toThrow(
    "invalid input syntax",
  );
});
