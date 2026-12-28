import { afterAll, beforeAll, expect, test } from "vitest";
import { startTaskTimer } from "@sharadox/work-web-library/task-timer-start";
import { listTimeEntries } from "@sharadox/work-web-library/time-entry-list";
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

test("keeps a timer already running on the task, and moves one from another task", async () => {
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
  await startTaskTimer(database, { taskId: cuttingId, accountId }, OPTIONS);
  await startTaskTimer(database, { taskId: cuttingId, accountId }, OPTIONS);
  expect(await listTimeEntries(database, { taskId: cuttingId }, OPTIONS)).toMatchObject([
    { staffMemberId, running: true },
  ]);
  await startTaskTimer(database, { taskId: sewingId, accountId }, OPTIONS);
  expect(await listTimeEntries(database, { taskId: cuttingId }, OPTIONS)).toMatchObject([{ running: false }]);
  expect(await listTimeEntries(database, { taskId: sewingId }, OPTIONS)).toMatchObject([{ running: true }]);
});
