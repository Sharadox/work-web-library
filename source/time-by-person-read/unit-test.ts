import { afterAll, beforeAll, expect, test } from "vitest";
import { setHourlyCost } from "@sharadox/work-web-library/hourly-cost-set";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { readTimeByPerson } from "@sharadox/work-web-library/time-by-person-read";
import { createManualTimeEntry } from "@sharadox/work-web-library/time-entry-create";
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

const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-02-01T00:00:00Z") };

test("sums each person's time on the days asked, its labor part, its cost and its labor's cost (as Profit per Job counts it)", async () => {
  const { taskId: sewing } = await fixture.task();
  const { taskId: ordering } = await fixture.task({ labor: false });
  const rosa = await fixture.staffMember("Rosa");
  const rui = await fixture.staffMember("Rui");
  // Vera only orders materials (not labor): a cost, but no labor minutes and no labor cost.
  const vera = await fixture.staffMember("Vera");
  await setHourlyCost(memory.database, { staffMemberId: vera, amount: 1400, effectiveFrom: "2027-01-01" });
  await setHourlyCost(memory.database, { staffMemberId: rosa, amount: 600, effectiveFrom: "2027-01-01" });
  const entry = (taskId: string, staffMemberId: string, day: string, minutes: number) =>
    createManualTimeEntry(
      memory.database,
      { taskId, staffMemberId, startedAt: new Date(`${day}T10:00:00Z`), minutes },
      options,
    );
  await entry(sewing, rosa, "2027-01-10", 60);
  await entry(ordering, rosa, "2027-01-11", 30);
  await entry(sewing, rui, "2027-01-12", 15);
  await entry(sewing, rui, "2027-01-20", 15);
  await entry(ordering, vera, "2027-01-11", 2);
  expect(await readTimeByPerson(memory.database, { from: "2027-01-10", to: "2027-01-12" }, options)).toEqual({
    from: "2027-01-10",
    to: "2027-01-12",
    staffMembers: [
      {
        staffMemberId: rosa,
        staffMemberName: "Rosa",
        minutes: 90,
        laborMinutes: 60,
        cost: { amount: 900, currency: "EUR" },
        laborCost: { amount: 600, currency: "EUR" },
        uncostedMinutes: 0,
      },
      {
        staffMemberId: rui,
        staffMemberName: "Rui",
        minutes: 15,
        laborMinutes: 15,
        cost: { amount: 0, currency: "EUR" },
        laborCost: { amount: 0, currency: "EUR" },
        uncostedMinutes: 15,
      },
      {
        staffMemberId: vera,
        staffMemberName: "Vera",
        minutes: 2,
        laborMinutes: 0,
        cost: { amount: 47, currency: "EUR" },
        laborCost: { amount: 0, currency: "EUR" },
        uncostedMinutes: 0,
      },
    ],
    minutes: 107,
    laborMinutes: 75,
    cost: { amount: 947, currency: "EUR" },
    laborCost: { amount: 600, currency: "EUR" },
    uncostedMinutes: 15,
  });
  await expect(readTimeByPerson(memory.database, { from: "2027-01-12", to: "2027-01-10" }, options)).rejects.toThrow(
    "date-range-invalid",
  );
});
