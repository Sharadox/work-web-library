import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { readFeed } from "@sharadox/work-web-library/feed-read";
import { createItemTasks } from "@sharadox/work-web-library/item-task-create";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import {
  acceptTestJob,
  createTestItem,
  createTestJob,
  seedTaskConfiguration,
  TEST_FEED_OPTIONS,
  type TaskConfiguration,
} from "@sharadox/work-web-library/test-fixture/task";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
let configuration: TaskConfiguration;
const accounts: string[] = [];

// 334 jobs of two sofas each: 2,004 open tasks; a job in three accepted, one in seven with a deadline, one task in five
// assigned to one of 50 accounts.
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  configuration = await seedTaskConfiguration(memory);
  const { database } = memory;
  for (let index = 0; index < 50; index += 1) accounts.push(await memory.createAccount());
  const taskIds: string[] = [];
  for (let job = 0; job < 334; job += 1) {
    const jobId = await createTestJob(database, { number: `J-BENCH-${String(job).padStart(4, "0")}` });
    for (const position of [0, 1]) {
      const itemId = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId, position });
      taskIds.push(...(await createItemTasks(database, itemId)));
    }
    if (job % 3 !== 0) await acceptTestJob(database, jobId, { acceptedAt: new Date(Date.UTC(2026, 10, 1, job)) });
    if (job % 7 === 0)
      await sql`insert into job_deadline (job_id, due_on) values (${jobId}, '2027-01-20')`.execute(database);
  }
  const assigned = taskIds.filter((_, index) => index % 5 === 0);
  await sql`insert into task_assignee (task_id, account_id)
    select task_id, (${sql.val(accounts)}::uuid[])[(ordinality - 1) % 50 + 1]
    from unnest(${sql.val(assigned)}::uuid[]) with ordinality as assigned (task_id, ordinality)`.execute(database);
}, 600_000);
afterAll(() => memory.close());

test("a person's feed from 2,000 open tasks and 50 accounts on PGlite", async ({ bench }) => {
  const open = await memory.database
    .selectFrom("task_open")
    .select(({ fn }) => fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow();
  expect(Number(open.count)).toBe(2004);
  const person = { accountId: accounts[7]!, roleIds: [configuration.sewerRoleId, configuration.fitterRoleId] };
  const feed = await readFeed(memory.database, person, TEST_FEED_OPTIONS);
  expect(feed.now.length + feed.next.length).toBeGreaterThan(0);
  const result = await bench("readFeed", () => readFeed(memory.database, person, TEST_FEED_OPTIONS)).run();
  console.info(`readFeed over 2,004 open tasks: mean ${result.latency.mean.toFixed(1)} ms`);
  expect(result.latency.mean).toBeLessThan(1000);
});
