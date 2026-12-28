import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { createTimeFixture } from "@sharadox/work-web-library/time-entry/test-fixture";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

import {
  readTimeEntry,
  selectTimeEntries,
  TIME_ENTRY_MINUTES_MAXIMUM,
  toTimeEntry,
} from "@sharadox/work-web-library/time-entry";
import { startTimeEntry } from "@sharadox/work-web-library/time-entry-start";
import { createManualTimeEntry } from "@sharadox/work-web-library/time-entry-create";

let memory: TestWorkDatabase;
let fixture: ReturnType<typeof createTimeFixture>;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  fixture = createTimeFixture(memory);
});
afterAll(() => memory.close());

const clock = new Date("2027-01-04T09:00:00Z");
const options = { ...EXAMPLE_WORK_OPTIONS, now: () => clock };
const MISSING = "01900000-0000-7000-8000-000000000000";

test("reads an entry with its job, its staff member and whether it is labor, or null", async () => {
  expect(TIME_ENTRY_MINUTES_MAXIMUM).toBe(1440);
  const { jobId, taskId } = await fixture.task({ onJob: true, labor: false });
  const staffMemberId = await fixture.staffMember("Rosa");
  const timeEntryId = await startTimeEntry(memory.database, { taskId, staffMemberId }, options);
  expect(await readTimeEntry(memory.database, timeEntryId, new Date("2027-01-04T09:30:20Z"))).toEqual({
    id: timeEntryId,
    taskId,
    jobId,
    staffMemberId,
    staffMemberName: "Rosa",
    startedAt: new Date("2027-01-04T09:00:00Z"),
    endedAt: null,
    minutes: 30,
    running: true,
    manual: false,
    labor: false,
  });
  // A clock behind the start counts no minutes.
  expect(await readTimeEntry(memory.database, timeEntryId, new Date("2027-01-04T08:00:00Z"))).toMatchObject({
    minutes: 0,
  });
  expect(await readTimeEntry(memory.database, MISSING, clock)).toBeNull();
});

test("an entry typed in ends at its start plus its minutes", async () => {
  const { taskId } = await fixture.task();
  const staffMemberId = await fixture.staffMember();
  const startedAt = new Date("2027-01-03T14:00:00Z");
  const timeEntryId = await createManualTimeEntry(
    memory.database,
    { taskId, staffMemberId, startedAt, minutes: 90 },
    options,
  );
  const [row] = await selectTimeEntries(memory.database).where("time_entry.id", "=", timeEntryId).execute();
  expect(toTimeEntry(row!, clock)).toMatchObject({
    startedAt,
    endedAt: new Date("2027-01-03T15:30:00Z"),
    minutes: 90,
    manual: true,
    running: false,
    labor: true,
  });
});
