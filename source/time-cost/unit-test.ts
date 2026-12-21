import { afterAll, beforeAll, expect, test } from "vitest";
import { setHourlyCost } from "@sharadox/work-web-library/hourly-cost-set";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { costTime } from "@sharadox/work-web-library/time-cost";
import { createManualTimeEntry } from "@sharadox/work-web-library/time-entry-create";
import { listTimeEntries } from "@sharadox/work-web-library/time-entry-list";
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

const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-08-01T00:00:00Z") };

test("costs each entry at the hourly cost effective on its day in the company's time zone", async () => {
  const { taskId } = await fixture.task();
  const rosa = await fixture.staffMember("Rosa");
  const ana = await fixture.staffMember("Ana");
  await setHourlyCost(memory.database, { staffMemberId: rosa, amount: 1000, effectiveFrom: "2027-01-01" });
  await setHourlyCost(memory.database, { staffMemberId: rosa, amount: 2000, effectiveFrom: "2027-07-01" });
  const entry = (staffMemberId: string, startedAt: string, minutes: number) =>
    createManualTimeEntry(memory.database, { taskId, staffMemberId, startedAt: new Date(startedAt), minutes }, options);
  await entry(rosa, "2026-12-31T10:00:00Z", 60); // before any hourly cost: unknown
  await entry(rosa, "2027-03-01T10:00:00Z", 45); // 1000 an hour: 750
  await entry(rosa, "2027-06-30T23:30:00Z", 1); // already the 1st of July in Lisbon (summer, UTC+1): 2000 an hour
  await entry(ana, "2027-03-01T10:00:00Z", 30); // no hourly cost at all
  const lines = await costTime(memory.database, await listTimeEntries(memory.database, { taskId }, options), options);
  expect(lines).toEqual([
    {
      staffMemberId: ana,
      staffMemberName: "Ana",
      minutes: 30,
      cost: { amount: 0, currency: "EUR" },
      uncostedMinutes: 30,
    },
    // 45 × 1000 / 60 + 1 × 2000 / 60 = 750 + 33.33…, rounded once.
    {
      staffMemberId: rosa,
      staffMemberName: "Rosa",
      minutes: 106,
      cost: { amount: 783, currency: "EUR" },
      uncostedMinutes: 60,
    },
  ]);
  expect(await costTime(memory.database, [], options)).toEqual([]);
});

test("two staff members of the same name come in the order of their ids", async () => {
  const { taskId } = await fixture.task();
  const first = await fixture.staffMember("Rui");
  const second = await fixture.staffMember("Rui");
  for (const staffMemberId of [second, first])
    await createManualTimeEntry(
      memory.database,
      { taskId, staffMemberId, startedAt: new Date("2027-03-01T10:00:00Z"), minutes: 10 },
      options,
    );
  const lines = await costTime(memory.database, await listTimeEntries(memory.database, { taskId }, options), options);
  expect(lines.map(({ staffMemberId }) => staffMemberId)).toEqual([first, second].sort());
});
