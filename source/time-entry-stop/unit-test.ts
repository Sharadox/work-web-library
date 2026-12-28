import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { createTimeFixture } from "@sharadox/work-web-library/time-entry/test-fixture";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

import { readTimeEntry } from "@sharadox/work-web-library/time-entry";
import { startTimeEntry } from "@sharadox/work-web-library/time-entry-start";
import { stopTimeEntry } from "@sharadox/work-web-library/time-entry-stop";

let memory: TestWorkDatabase;
let fixture: ReturnType<typeof createTimeFixture>;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  fixture = createTimeFixture(memory);
});
afterAll(() => memory.close());

let clock = new Date("2027-01-04T09:00:00Z");
const options = { ...EXAMPLE_WORK_OPTIONS, now: () => clock };

test("stops the staff member's running entry at now", async () => {
  const { taskId } = await fixture.task();
  const staffMemberId = await fixture.staffMember();
  const timeEntryId = await startTimeEntry(memory.database, { taskId, staffMemberId }, options);
  clock = new Date("2027-01-04T10:15:00Z");
  expect(await stopTimeEntry(memory.database, { staffMemberId }, options)).toMatchObject({
    id: timeEntryId,
    endedAt: clock,
    minutes: 75,
    running: false,
  });
  await expect(stopTimeEntry(memory.database, { staffMemberId }, options)).rejects.toThrow("time-entry-not-running");
});

test("a clock behind the start still ends the entry after it", async () => {
  const { taskId } = await fixture.task();
  const staffMemberId = await fixture.staffMember();
  clock = new Date("2027-01-05T09:00:00Z");
  const timeEntryId = await startTimeEntry(memory.database, { taskId, staffMemberId }, options);
  clock = new Date("2027-01-05T08:00:00Z");
  await stopTimeEntry(memory.database, { staffMemberId }, options);
  expect((await readTimeEntry(memory.database, timeEntryId, clock))!.endedAt).toEqual(
    new Date("2027-01-05T09:00:00.001Z"),
  );
});
