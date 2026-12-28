import { holdTask } from "@sharadox/work-web-library/task-hold";
import { resumeTask } from "@sharadox/work-web-library/task-resume";
import { startTask } from "@sharadox/work-web-library/task-start";
import { listTimeEntries } from "@sharadox/work-web-library/time-entry-list";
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

test("holding a started task stops its timers; resuming it starts the resumer's again", async () => {
  const { database } = memory;
  const { cuttingId, sewingId } = await createTestSofaJob(database, configuration);
  const accountId = await memory.createAccount();
  const { id: staffMemberId } = await database
    .insertInto("staff_member")
    .values({ name: "Vera" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("staff_member_account")
    .values({ staff_member_id: staffMemberId, account_id: accountId })
    .execute();
  await startTask(database, { taskId: cuttingId, accountId }, OPTIONS);
  await holdTask(database, { taskId: cuttingId, reason: "Lunch." }, OPTIONS);
  expect(await listTimeEntries(database, { taskId: cuttingId }, OPTIONS)).toMatchObject([{ running: false }]);
  await resumeTask(database, { taskId: cuttingId, accountId }, OPTIONS);
  const entries = await listTimeEntries(database, { taskId: cuttingId }, OPTIONS);
  expect(entries.map((entry) => [entry.staffMemberId, entry.running]).sort()).toEqual([
    [staffMemberId, false],
    [staffMemberId, true],
  ]);
  // A task never started isn't timed when it is resumed.
  await holdTask(database, { taskId: sewingId, reason: "Fabric late." }, OPTIONS);
  await resumeTask(database, { taskId: sewingId, accountId }, OPTIONS);
  expect(await listTimeEntries(database, { taskId: sewingId }, OPTIONS)).toEqual([]);
});
