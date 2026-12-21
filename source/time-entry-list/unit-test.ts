import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { createTimeFixture } from "@sharadox/work-web-library/time-entry/test-fixture";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

import { createManualTimeEntry } from "@sharadox/work-web-library/time-entry-create";
import { listTimeEntries } from "@sharadox/work-web-library/time-entry-list";
import { startTimeEntry } from "@sharadox/work-web-library/time-entry-start";

let memory: TestWorkDatabase;
let fixture: ReturnType<typeof createTimeFixture>;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  fixture = createTimeFixture(memory);
});
afterAll(() => memory.close());

const clock = new Date("2027-01-04T09:00:00Z");
const options = { ...EXAMPLE_WORK_OPTIONS, now: () => clock };

test("lists entries by task, job, staff member and the days they start on, the latest first", async () => {
  const job = await fixture.job();
  const { taskId: itemTask } = await fixture.task({ within: job });
  const { taskId: jobTask } = await fixture.task({ within: job, onJob: true });
  const { taskId: elsewhere } = await fixture.task();
  const rosa = await fixture.staffMember("Rosa");
  const rui = await fixture.staffMember("Rui");
  const manual = (taskId: string, staffMemberId: string, startedAt: string) =>
    createManualTimeEntry(
      memory.database,
      { taskId, staffMemberId, startedAt: new Date(startedAt), minutes: 30 },
      options,
    );
  // Days are read in Lisbon: 2027-01-02T23:30Z is still the 2nd there.
  const first = await manual(itemTask, rosa, "2027-01-02T23:30:00Z");
  const second = await manual(jobTask, rui, "2027-01-03T10:00:00Z");
  const third = await manual(elsewhere, rosa, "2027-01-03T11:00:00Z");
  const running = await startTimeEntry(memory.database, { taskId: jobTask, staffMemberId: rosa }, options);
  const ids = async (filter: Parameters<typeof listTimeEntries>[1]) =>
    (await listTimeEntries(memory.database, filter, options)).map(({ id }) => id);
  expect(await ids({ jobId: job.jobId })).toEqual([running, second, first]);
  expect(await ids({ taskId: jobTask })).toEqual([running, second]);
  expect(await ids({ staffMemberId: rosa })).toEqual([running, third, first]);
  expect(await ids({ staffMemberId: rosa, from: "2027-01-03", to: "2027-01-03" })).toEqual([third]);
  expect(await ids({ jobId: job.jobId, to: "2027-01-02" })).toEqual([first]);
  expect(await ids({ jobId: job.jobId, from: "2027-01-04" })).toEqual([running]);
  await expect(listTimeEntries(memory.database, { from: "2027-01-04", to: "2027-01-03" }, options)).rejects.toThrow(
    "date-range-invalid",
  );
  await expect(listTimeEntries(memory.database, { from: "2027-02-30" }, options)).rejects.toThrow("date-invalid");
});
