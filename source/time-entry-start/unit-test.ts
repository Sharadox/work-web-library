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

const clock = new Date("2027-01-04T09:00:00Z");
const options = { ...EXAMPLE_WORK_OPTIONS, now: () => clock };
const MISSING = "01900000-0000-7000-8000-000000000000";

test("starts one running entry per staff member, on an open task", async () => {
  const { taskId } = await fixture.task();
  const { taskId: otherTaskId } = await fixture.task();
  const rosa = await fixture.staffMember("Rosa");
  const rui = await fixture.staffMember("Rui");
  const timeEntryId = await startTimeEntry(memory.database, { taskId, staffMemberId: rosa }, options);
  expect(await readRunningTimeEntry(memory.database, rosa, options)).toMatchObject({ id: timeEntryId, running: true });
  await expect(startTimeEntry(memory.database, { taskId: otherTaskId, staffMemberId: rosa }, options)).rejects.toThrow(
    "time-entry-running",
  );
  // Two people time the same task at once.
  await startTimeEntry(memory.database, { taskId, staffMemberId: rui }, options);
});

test("refuses a closed task, a task or a staff member that isn't there", async () => {
  const { taskId: finished } = await fixture.task();
  const { taskId: canceled } = await fixture.task();
  const staffMemberId = await fixture.staffMember();
  await fixture.finish(finished);
  await fixture.cancel(canceled);
  for (const taskId of [finished, canceled])
    await expect(startTimeEntry(memory.database, { taskId, staffMemberId }, options)).rejects.toThrow("task-closed");
  await expect(startTimeEntry(memory.database, { taskId: MISSING, staffMemberId }, options)).rejects.toThrow(
    "task-missing",
  );
  await expect(startTimeEntry(memory.database, { taskId: finished, staffMemberId: MISSING }, options)).rejects.toThrow(
    "staff-member-missing",
  );
});

test("finishing the task stops its running entries", async () => {
  const { taskId } = await fixture.task();
  const staffMemberId = await fixture.staffMember();
  await startTimeEntry(memory.database, { taskId, staffMemberId }, options);
  await fixture.finish(taskId);
  expect(await readRunningTimeEntry(memory.database, staffMemberId, options)).toBeNull();
  const { taskId: next } = await fixture.task();
  await startTimeEntry(memory.database, { taskId: next, staffMemberId }, options);
});
