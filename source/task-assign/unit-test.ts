import { assignTask } from "@sharadox/work-web-library/task-assign";
import { unassignTask } from "@sharadox/work-web-library/task-unassign";
import { cancelTask } from "@sharadox/work-web-library/task-cancel";
import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import {
  createTestSofaJob,
  runSql,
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

const assignees = (taskId: string) =>
  memory.database.selectFrom("task_assignee").select("account_id").where("task_id", "=", taskId).execute();

test("assigns a task to an Account once, and unassigns it", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  const accountId = await memory.createAccount();
  await assignTask(database, { taskId: cuttingId, accountId });
  await assignTask(database, { taskId: cuttingId, accountId });
  expect(await assignees(cuttingId)).toEqual([{ account_id: accountId }]);
  await unassignTask(database, { taskId: cuttingId, accountId });
  await unassignTask(database, { taskId: cuttingId, accountId });
  expect(await assignees(cuttingId)).toEqual([]);
});

test("refuses a missing task or Account, or a closed task", async () => {
  const { database } = memory;
  const { cuttingId, sewingId } = await createTestSofaJob(database, configuration);
  const accountId = await memory.createAccount();
  await expect(assignTask(database, { taskId: MISSING, accountId })).rejects.toThrow("task-missing");
  await expect(assignTask(database, { taskId: cuttingId, accountId: MISSING })).rejects.toThrow("account-missing");
  await expect(assignTask(database, { taskId: sewingId, accountId: "not an id" })).rejects.toThrow(
    "invalid input syntax",
  );
  await cancelTask(database, { taskId: sewingId }, OPTIONS);
  await expect(assignTask(database, { taskId: sewingId, accountId })).rejects.toThrow("task-closed");
  await runSql(
    database,
    sql`insert into task_started (task_id) values (${cuttingId})`,
    sql`insert into task_finished (task_id) values (${cuttingId})`,
  );
  await expect(assignTask(database, { taskId: cuttingId, accountId })).rejects.toThrow("task-closed");
});
