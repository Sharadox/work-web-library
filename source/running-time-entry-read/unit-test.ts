import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { createTimeFixture } from "@sharadox/work-web-library/time-entry/test-fixture";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

import { readRunningTimeEntry } from "@sharadox/work-web-library/running-time-entry-read";
import { startTimeEntry } from "@sharadox/work-web-library/time-entry-start";

let memory: TestWorkDatabase;
let fixture: ReturnType<typeof createTimeFixture>;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  fixture = createTimeFixture(memory);
});
afterAll(() => memory.close());

let clock = new Date("2027-01-04T09:00:00Z");
const options = { ...EXAMPLE_WORK_OPTIONS, now: () => clock };

test("reads a staff member's running entry for the timer bar, or null", async () => {
  const { taskId } = await fixture.task();
  const staffMemberId = await fixture.staffMember();
  expect(await readRunningTimeEntry(memory.database, staffMemberId, options)).toBeNull();
  const timeEntryId = await startTimeEntry(memory.database, { taskId, staffMemberId }, options);
  clock = new Date("2027-01-04T09:45:00Z");
  expect(await readRunningTimeEntry(memory.database, staffMemberId, options)).toMatchObject({
    id: timeEntryId,
    taskId,
    minutes: 45,
  });
});
