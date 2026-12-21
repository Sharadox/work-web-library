import { afterAll, beforeAll, expect, test } from "vitest";
import { listHourlyCosts } from "@sharadox/work-web-library/hourly-cost-list";
import { createStaffMember } from "@sharadox/work-web-library/staff-member-create";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("lists no hourly costs for a staff member without any", async () => {
  const staffMemberId = await createStaffMember(memory.database, { name: "Rosa" });
  expect(await listHourlyCosts(memory.database, staffMemberId, { currency: "EUR" })).toEqual([]);
});
