import { startTask } from "@sharadox/work-web-library/task-start";
import { readTaskStates } from "@sharadox/work-web-library/task-state-read";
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
