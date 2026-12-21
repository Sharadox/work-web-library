import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { createTimeFixture } from "@sharadox/work-web-library/time-entry/test-fixture";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

import { readTimeEntry } from "@sharadox/work-web-library/time-entry";
import { createManualTimeEntry } from "@sharadox/work-web-library/time-entry-create";
import { startTimeEntry } from "@sharadox/work-web-library/time-entry-start";
import { stopTimeEntry } from "@sharadox/work-web-library/time-entry-stop";
import { updateTimeEntry } from "@sharadox/work-web-library/time-entry-update";

let memory: TestWorkDatabase;
let fixture: ReturnType<typeof createTimeFixture>;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  fixture = createTimeFixture(memory);
});
afterAll(() => memory.close());

let clock = new Date("2027-01-04T09:00:00Z");
const options = { ...EXAMPLE_WORK_OPTIONS, now: () => clock };
const MISSING = "01900000-0000-7000-8000-000000000000";

test("changes an entry typed in: its start, its minutes or both", async () => {
  const { taskId } = await fixture.task();
  const staffMemberId = await fixture.staffMember();
  const timeEntryId = await createManualTimeEntry(
    memory.database,
    { taskId, staffMemberId, startedAt: new Date("2027-01-04T07:00:00Z"), minutes: 60 },
    options,
  );
  await updateTimeEntry(memory.database, { timeEntryId, minutes: 30 }, options);
  await updateTimeEntry(memory.database, { timeEntryId, startedAt: new Date("2027-01-04T06:00:00Z") }, options);
  await updateTimeEntry(memory.database, { timeEntryId }, options);
  expect(await readTimeEntry(memory.database, timeEntryId, clock)).toMatchObject({
    startedAt: new Date("2027-01-04T06:00:00Z"),
    minutes: 30,
  });
  await expect(updateTimeEntry(memory.database, { timeEntryId, minutes: 0 }, options)).rejects.toThrow(
    "time-entry-minutes-invalid",
  );
  await expect(updateTimeEntry(memory.database, { timeEntryId, minutes: 200 }, options)).rejects.toThrow(
    "time-entry-future",
  );
  await expect(updateTimeEntry(memory.database, { timeEntryId, endedAt: clock }, options)).rejects.toThrow(
    "time-entry-manual",
  );
});

test("changes a timed entry's end, never a running one's", async () => {
  const { taskId } = await fixture.task();
  const staffMemberId = await fixture.staffMember();
  const timeEntryId = await startTimeEntry(memory.database, { taskId, staffMemberId }, options);
  await expect(updateTimeEntry(memory.database, { timeEntryId, endedAt: clock }, options)).rejects.toThrow(
    "time-entry-running",
  );
  clock = new Date("2027-01-04T12:00:00Z");
  await stopTimeEntry(memory.database, { staffMemberId }, options);
  await updateTimeEntry(memory.database, { timeEntryId, endedAt: new Date("2027-01-04T11:00:00Z") }, options);
  await updateTimeEntry(memory.database, { timeEntryId }, options);
  expect(await readTimeEntry(memory.database, timeEntryId, clock)).toMatchObject({ minutes: 120 });
  await expect(
    updateTimeEntry(memory.database, { timeEntryId, endedAt: new Date("2027-01-04T09:00:00Z") }, options),
  ).rejects.toThrow("time-entry-end-invalid");
  await expect(
    updateTimeEntry(memory.database, { timeEntryId, endedAt: new Date("2027-01-04T13:00:00Z") }, options),
  ).rejects.toThrow("time-entry-future");
  await expect(updateTimeEntry(memory.database, { timeEntryId, minutes: 10 }, options)).rejects.toThrow(
    "time-entry-not-manual",
  );
  await expect(updateTimeEntry(memory.database, { timeEntryId, startedAt: clock }, options)).rejects.toThrow(
    "time-entry-not-manual",
  );
  await expect(updateTimeEntry(memory.database, { timeEntryId: MISSING, endedAt: clock }, options)).rejects.toThrow(
    "time-entry-missing",
  );
});
