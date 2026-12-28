import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { createTimeFixture } from "@sharadox/work-web-library/time-entry/test-fixture";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

import { readRunningTimeEntry } from "@sharadox/work-web-library/running-time-entry-read";
import { readTimeEntry } from "@sharadox/work-web-library/time-entry";
import { deleteTimeEntry } from "@sharadox/work-web-library/time-entry-delete";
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

test("deletes an entry, a running one too", async () => {
  const { taskId } = await fixture.task();
  const staffMemberId = await fixture.staffMember();
  const timeEntryId = await startTimeEntry(memory.database, { taskId, staffMemberId }, options);
  await deleteTimeEntry(memory.database, timeEntryId);
  expect(await readTimeEntry(memory.database, timeEntryId, clock)).toBeNull();
  expect(await readRunningTimeEntry(memory.database, staffMemberId, options)).toBeNull();
  await expect(deleteTimeEntry(memory.database, timeEntryId)).rejects.toThrow("time-entry-missing");
});
