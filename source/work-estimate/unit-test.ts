import { estimateWork } from "@sharadox/work-web-library/work-estimate";
import { createTask } from "@sharadox/work-web-library/task-create";
import { createTestJob } from "@sharadox/work-web-library/test-fixture/task";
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

test("estimates every accepted job's finish from the open tasks and the workers given", async () => {
  const { database } = memory;
  const { jobId } = await createTestSofaJob(database, configuration);
  const quoted = await createTestJob(database);
  await createTask(database, { jobId: quoted, taskTypeId: configuration.measuringTypeId });
  const [sewer, fitter] = [await memory.createAccount(), await memory.createAccount()];
  const workers = [
    { accountId: sewer, roleIds: [configuration.sewerRoleId], absences: [] },
    { accountId: fitter, roleIds: [configuration.fitterRoleId], absences: [] },
  ];
  const estimate = await estimateWork(database, { workers }, OPTIONS);
  // Cutting half a day, sewing two days, upholstery three days, from Monday 4 January.
  expect(estimate.jobs).toEqual([{ jobId, finishOn: "2027-01-11", uncertain: false }]);
  expect(estimate.tasks.size).toBe(3);
  const nobody = await estimateWork(database, { workers: [] }, OPTIONS);
  expect(nobody.jobs).toEqual([{ jobId, finishOn: "2027-01-04", uncertain: true }]);
});
