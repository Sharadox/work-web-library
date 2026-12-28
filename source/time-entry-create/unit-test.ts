import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { createTimeFixture } from "@sharadox/work-web-library/time-entry/test-fixture";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

import { readTimeEntry } from "@sharadox/work-web-library/time-entry";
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

test("types in an entry afterwards, on any task, even a finished one", async () => {
  const { taskId } = await fixture.task();
  await fixture.finish(taskId);
  const staffMemberId = await fixture.staffMember();
  const startedAt = new Date("2027-01-04T07:00:00Z");
  const timeEntryId = await createManualTimeEntry(
    memory.database,
    { taskId, staffMemberId, startedAt, minutes: 120 },
    options,
  );
  expect(await readTimeEntry(memory.database, timeEntryId, clock)).toMatchObject({
    startedAt,
    minutes: 120,
    manual: true,
  });
});

test("refuses wrong minutes, time in the future, a task or a staff member that isn't there", async () => {
  const { taskId } = await fixture.task();
  const staffMemberId = await fixture.staffMember();
  const startedAt = new Date("2027-01-04T07:00:00Z");
  for (const minutes of [0, 1441, 1.5])
    await expect(
      createManualTimeEntry(memory.database, { taskId, staffMemberId, startedAt, minutes }, options),
    ).rejects.toThrow("time-entry-minutes-invalid");
  await expect(
    createManualTimeEntry(memory.database, { taskId, staffMemberId, startedAt, minutes: 121 }, options),
  ).rejects.toThrow("time-entry-future");
  await expect(
    createManualTimeEntry(memory.database, { taskId, staffMemberId, startedAt: new Date("x"), minutes: 1 }, options),
  ).rejects.toThrow("time-entry-start-invalid");
  await expect(
    createManualTimeEntry(memory.database, { taskId: MISSING, staffMemberId, startedAt, minutes: 1 }, options),
  ).rejects.toThrow("task-missing");
  await expect(
    createManualTimeEntry(memory.database, { taskId, staffMemberId: MISSING, startedAt, minutes: 1 }, options),
  ).rejects.toThrow("staff-member-missing");
});
