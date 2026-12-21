import { readFeed } from "@sharadox/work-web-library/feed-read";
import { startTask } from "@sharadox/work-web-library/task-start";
import { createTask } from "@sharadox/work-web-library/task-create";
import { createTestJob } from "@sharadox/work-web-library/test-fixture/task";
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

test("a person's feed: their Roles' tasks of accepted jobs, by acceptance; assigned ones only for their assignees", async () => {
  const { database } = memory;
  const first = await createTestSofaJob(database, configuration, { acceptedAt: new Date("2026-12-01T10:00:00Z") });
  const second = await createTestSofaJob(database, configuration, { acceptedAt: new Date("2026-12-02T10:00:00Z") });
  const quoted = await createTestSofaJob(database, configuration, { accepted: false });
  const [sewer, other] = [await memory.createAccount(), await memory.createAccount()];
  await runSql(database, sql`insert into task_assignee (task_id, account_id) values (${second.cuttingId}, ${other})`);
  await startTask(database, { taskId: first.cuttingId }, OPTIONS);
  const feed = await readFeed(database, { accountId: sewer, roleIds: [configuration.sewerRoleId] }, OPTIONS);
  expect(feed.now.map((entry) => entry.task.id)).toEqual([first.cuttingId]);
  expect(feed.next.map((entry) => entry.task.id)).toEqual([first.sewingId, second.sewingId]);
  expect(feed.assignedToOthers.map((entry) => entry.task.id)).toEqual([second.cuttingId]);
  expect(feed.next.some((entry) => entry.task.jobId === quoted.jobId)).toBe(false);
  expect(feed.next[0]!.blockers).toEqual([{ kind: "dependency", subjectId: first.cuttingId, expectedOn: null }]);

  const theirs = await readFeed(database, { accountId: other, roleIds: [] }, OPTIONS);
  expect(theirs.now.map((entry) => entry.task.id)).toEqual([second.cuttingId]);
  const roleless = await readFeed(database, { accountId: sewer, roleIds: [] }, OPTIONS);
  expect([...roleless.now, ...roleless.next, ...roleless.onHold, ...roleless.assignedToOthers]).toEqual([]);
});

test("a measuring visit before acceptance; a job starting tomorrow is scheduled; filters narrow it", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  const measuring = await createTask(database, { jobId, taskTypeId: configuration.measuringTypeId });
  const booked = await createTestSofaJob(database, configuration);
  await runSql(database, sql`insert into job_start (job_id, starts_on) values (${booked.jobId}, '2027-01-05')`);
  const accountId = await memory.createAccount();
  const measurer = await readFeed(database, { accountId, roleIds: [configuration.measurerRoleId] }, OPTIONS);
  expect(measurer.now.map((entry) => entry.task.id)).toContain(measuring);
  const sewer = await readFeed(
    database,
    { accountId, roleIds: [configuration.sewerRoleId], filter: { jobIds: [booked.jobId] } },
    OPTIONS,
  );
  expect(sewer.now).toEqual([]);
  expect(sewer.next.map((entry) => [entry.task.id, entry.task.state])).toEqual([
    [booked.cuttingId, "scheduled"],
    [booked.sewingId, "blocked"],
  ]);
});
