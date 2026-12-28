import { afterAll, beforeAll, expect, test } from "vitest";
import { listHourlyCosts } from "@sharadox/work-web-library/hourly-cost-list";
import { setHourlyCost } from "@sharadox/work-web-library/hourly-cost-set";
import { createStaffMember } from "@sharadox/work-web-library/staff-member-create";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("sets a staff member's hourly cost from a date, replacing the one of that date", async () => {
  const staffMemberId = await createStaffMember(memory.database, { name: "Rosa" });
  await setHourlyCost(memory.database, { staffMemberId, amount: 1500, effectiveFrom: "2027-01-01" });
  await setHourlyCost(memory.database, { staffMemberId, amount: 1800, effectiveFrom: "2027-06-01" });
  await setHourlyCost(memory.database, { staffMemberId, amount: 1600, effectiveFrom: "2027-01-01" });
  const costs = await listHourlyCosts(memory.database, staffMemberId, { currency: "EUR" });
  expect(costs.map(({ amount, effectiveFrom }) => [amount.amount, effectiveFrom])).toEqual([
    [1600, "2027-01-01"],
    [1800, "2027-06-01"],
  ]);
  expect(costs[0]).toMatchObject({ staffMemberId, amount: { currency: "EUR" }, id: expect.any(String) });
});

test("refuses a wrong amount, a wrong date or a staff member that isn't there", async () => {
  const staffMemberId = await createStaffMember(memory.database, { name: "Rui" });
  for (const amount of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1])
    await expect(
      setHourlyCost(memory.database, { staffMemberId, amount, effectiveFrom: "2027-01-01" }),
    ).rejects.toThrow("hourly-cost-invalid");
  for (const effectiveFrom of ["2027-02-30", "1/1/2027"])
    await expect(setHourlyCost(memory.database, { staffMemberId, amount: 1, effectiveFrom })).rejects.toThrow(
      "date-invalid",
    );
  await expect(
    setHourlyCost(memory.database, {
      staffMemberId: "01900000-0000-7000-8000-000000000000",
      amount: 1,
      effectiveFrom: "2027-01-01",
    }),
  ).rejects.toThrow("staff-member-missing");
});
