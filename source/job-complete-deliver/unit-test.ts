import { deliverCompleteJob } from "@sharadox/work-web-library/job-complete-deliver";
import { cancelTask } from "@sharadox/work-web-library/task-cancel";
import { finishTask } from "@sharadox/work-web-library/task-finish";
import { createJobTasks } from "@sharadox/work-web-library/job-task-create";
import { acceptTestJob, createTestItem, createTestJob } from "@sharadox/work-web-library/test-fixture/task";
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

test("a job already delivered, canceled, without items or with an item not done stays as it is", async () => {
  const { database } = memory;
  const empty = await createTestJob(database);
  await acceptTestJob(database, empty);
  expect(await deliverCompleteJob(database, empty)).toBe(false);

  const { jobId, cuttingId, sewingId, upholsteryId } = await createTestSofaJob(database, configuration);
  expect(await deliverCompleteJob(database, jobId)).toBe(false);
  for (const taskId of [cuttingId, sewingId, upholsteryId]) await finishTask(database, { taskId }, OPTIONS);
  expect(await deliverCompleteJob(database, jobId)).toBe(false);

  const canceled = await createTestSofaJob(database, configuration);
  for (const taskId of [canceled.cuttingId, canceled.sewingId, canceled.upholsteryId])
    await runSql(
      database,
      sql`insert into task_started (task_id) values (${taskId})`,
      sql`insert into task_finished (task_id) values (${taskId})`,
    );
  await runSql(database, sql`insert into job_canceled (job_id, reason_text) values (${canceled.jobId}, 'Gone.')`);
  expect(await deliverCompleteJob(database, canceled.jobId)).toBe(false);
});

test("an item whose tasks are all canceled isn't done; canceled job tasks don't count", async () => {
  const { database } = memory;
  const { jobId, cuttingId, sewingId, upholsteryId } = await createTestSofaJob(database, configuration);
  for (const taskId of [cuttingId, sewingId, upholsteryId]) await cancelTask(database, { taskId }, OPTIONS);
  expect(await deliverCompleteJob(database, jobId)).toBe(false);

  const second = await createTestJob(database);
  await createTestItem(database, { jobId: second, itemTypeId: configuration.plainTypeId });
  await acceptTestJob(database, second);
  const [delivery, installation] = await createJobTasks(database, second, { optionalKeys: ["installation"] });
  await cancelTask(database, { taskId: installation! }, OPTIONS);
  expect(await deliverCompleteJob(database, second)).toBe(false);
  expect(await finishTask(database, { taskId: delivery! }, OPTIONS)).toEqual({ jobDelivered: true });
});

test("a job that isn't there is not delivered", async () => {
  expect(await deliverCompleteJob(memory.database, MISSING)).toBe(false);
});
