import { afterAll, beforeAll, expect, test } from "vitest";
import { setHourlyCost } from "@sharadox/work-web-library/hourly-cost-set";
import { readJobLabor } from "@sharadox/work-web-library/job-labor-read";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { createManualTimeEntry } from "@sharadox/work-web-library/time-entry-create";
import { startTimeEntry } from "@sharadox/work-web-library/time-entry-start";
import { createTimeFixture } from "@sharadox/work-web-library/time-entry/test-fixture";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
let fixture: ReturnType<typeof createTimeFixture>;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  fixture = createTimeFixture(memory);
});
afterAll(() => memory.close());

let clock = new Date("2027-01-04T09:00:00Z");
const options = { ...EXAMPLE_WORK_OPTIONS, now: () => clock };

test("counts the labor on a job's tasks, running time up to now, per staff member and in total", async () => {
  const job = await fixture.job();
  const { taskId: sewing } = await fixture.task({ within: job });
  const { taskId: delivery } = await fixture.task({ within: job, onJob: true });
  const { taskId: ordering } = await fixture.task({ within: job, labor: false });
  const { taskId: elsewhere } = await fixture.task();
  const rosa = await fixture.staffMember("Rosa");
  const rui = await fixture.staffMember("Rui");
  await setHourlyCost(memory.database, { staffMemberId: rosa, amount: 1200, effectiveFrom: "2027-01-01" });
  const entry = (taskId: string, staffMemberId: string, minutes: number) =>
    createManualTimeEntry(
      memory.database,
      { taskId, staffMemberId, startedAt: new Date("2027-01-03T10:00:00Z"), minutes },
      options,
    );
  await entry(sewing, rosa, 60);
  await entry(ordering, rosa, 600);
  await entry(elsewhere, rosa, 600);
  await entry(delivery, rui, 30);
  await startTimeEntry(memory.database, { taskId: delivery, staffMemberId: rosa }, options);
  clock = new Date("2027-01-04T09:30:00Z");
  expect(await readJobLabor(memory.database, job.jobId, options)).toEqual({
    jobId: job.jobId,
    staffMembers: [
      {
        staffMemberId: rosa,
        staffMemberName: "Rosa",
        minutes: 90,
        cost: { amount: 1800, currency: "EUR" },
        uncostedMinutes: 0,
      },
      {
        staffMemberId: rui,
        staffMemberName: "Rui",
        minutes: 30,
        cost: { amount: 0, currency: "EUR" },
        uncostedMinutes: 30,
      },
    ],
    minutes: 120,
    cost: { amount: 1800, currency: "EUR" },
    uncostedMinutes: 30,
  });
});

test("a job without time has no labor; a job that isn't there is refused", async () => {
  const { jobId } = await fixture.job();
  expect(await readJobLabor(memory.database, jobId, options)).toEqual({
    jobId,
    staffMembers: [],
    minutes: 0,
    cost: { amount: 0, currency: "EUR" },
    uncostedMinutes: 0,
  });
  await expect(readJobLabor(memory.database, "01900000-0000-7000-8000-000000000000", options)).rejects.toThrow(
    "job-missing",
  );
});
