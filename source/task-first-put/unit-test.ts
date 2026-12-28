import { putTaskFirst } from "@sharadox/work-web-library/task-first-put";
import { readFeed } from "@sharadox/work-web-library/feed-read";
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

test("puts a task first in the person's feed: its P one above the highest other", async () => {
  const { database } = memory;
  const first = await createTestSofaJob(database, configuration);
  const second = await createTestSofaJob(database, configuration);
  const accountId = await memory.createAccount();
  await runSql(
    database,
    sql`insert into job_priority (job_id, value) values (${first.jobId}, 3)`,
    sql`insert into job_priority (job_id, value) values (${second.jobId}, 1)`,
  );
  const person = { accountId, roleIds: [configuration.sewerRoleId] };
  expect(await putTaskFirst(database, { taskId: second.cuttingId, ...person }, OPTIONS)).toBe(3);
  const feed = await readFeed(database, person, OPTIONS);
  expect(feed.now.map((entry) => [entry.task.id, entry.priority])).toEqual([
    [second.cuttingId, 4],
    [first.cuttingId, 3],
  ]);
  expect(await putTaskFirst(database, { taskId: second.cuttingId, ...person }, OPTIONS)).toBe(3);
  await expect(putTaskFirst(database, { taskId: MISSING, ...person }, OPTIONS)).rejects.toThrow("task-missing");
});

test("in an empty feed a task's P becomes 1", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  const accountId = await memory.createAccount();
  expect(await putTaskFirst(database, { taskId: cuttingId, accountId, roleIds: [] }, OPTIONS)).toBe(1);
});
