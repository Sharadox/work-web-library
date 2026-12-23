import { startTask } from "@sharadox/work-web-library/task-start";
import { readTaskStates } from "@sharadox/work-web-library/task-state-read";
import { sql } from "kysely";
import { finishTask } from "@sharadox/work-web-library/task-finish";
import { listTimeEntries } from "@sharadox/work-web-library/time-entry-list";
import { startTimeEntry } from "@sharadox/work-web-library/time-entry-start";
import { readRunningTimeEntry } from "@sharadox/work-web-library/running-time-entry-read";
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

test("starts a ready task", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  await startTask(database, { taskId: cuttingId }, OPTIONS);
  expect((await readTaskStates(database, [cuttingId], OPTIONS)).get(cuttingId)!.state).toBe("started");
  await expect(startTask(database, { taskId: cuttingId }, OPTIONS)).rejects.toThrow("task-started");
});

test("refuses a blocked, scheduled or missing task", async () => {
  const { database } = memory;
  const { jobId, sewingId, cuttingId } = await createTestSofaJob(database, configuration);
  await expect(startTask(database, { taskId: sewingId }, OPTIONS)).rejects.toMatchObject({
    reason: "task-blocked",
  });
  await runSql(database, sql`insert into job_start (job_id, starts_on) values (${jobId}, '2027-02-01')`);
  await expect(startTask(database, { taskId: cuttingId }, OPTIONS)).rejects.toThrow("task-scheduled");
  await expect(startTask(database, { taskId: MISSING }, OPTIONS)).rejects.toThrow("task-missing");
});

/** A staff member linked to a new Account, as the person who starts tasks in the workshop. */
async function createWorker(name: string) {
  const accountId = await memory.createAccount();
  const { id: staffMemberId } = await memory.database
    .insertInto("staff_member")
    .values({ name })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("staff_member_account")
    .values({ staff_member_id: staffMemberId, account_id: accountId })
    .execute();
  return { accountId, staffMemberId };
}

test("starting a task records the starter's time until it is finished", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  const { accountId, staffMemberId } = await createWorker("Vera");
  const startedAt = new Date(Date.now() - 90 * 60_000);
  await startTask(database, { taskId: cuttingId, accountId }, { ...OPTIONS, now: () => startedAt });
  expect(await readRunningTimeEntry(database, staffMemberId, OPTIONS)).toMatchObject({ taskId: cuttingId });
  await finishTask(database, { taskId: cuttingId }, OPTIONS);
  const [entry, ...others] = await listTimeEntries(database, { taskId: cuttingId }, OPTIONS);
  expect(others).toEqual([]);
  expect(entry).toMatchObject({ staffMemberId, running: false });
  expect(entry!.minutes).toBeGreaterThanOrEqual(89);
  expect(entry!.minutes).toBeLessThanOrEqual(91);
});

test("starting a task moves the starter's running timer from another task; no timer without a staff member", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  const { cuttingId: otherId } = await createTestSofaJob(database, configuration);
  const { accountId, staffMemberId } = await createWorker("Nilson");
  await startTimeEntry(database, { taskId: otherId, staffMemberId }, OPTIONS);
  await startTask(database, { taskId: cuttingId, accountId }, OPTIONS);
  expect(await readRunningTimeEntry(database, staffMemberId, OPTIONS)).toMatchObject({ taskId: cuttingId });
  expect(await listTimeEntries(database, { taskId: otherId }, OPTIONS)).toMatchObject([{ running: false }]);

  const { cuttingId: unlinkedId } = await createTestSofaJob(database, configuration);
  await startTask(database, { taskId: unlinkedId, accountId: await memory.createAccount() }, OPTIONS);
  expect(await listTimeEntries(database, { taskId: unlinkedId }, OPTIONS)).toEqual([]);
});
