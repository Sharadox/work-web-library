import { afterAll, beforeAll, expect, test } from "vitest";
import { createStaffMember } from "@sharadox/work-web-library/staff-member-create";
import { readStaffMember } from "@sharadox/work-web-library/staff-member-read";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("reads a staff member, or null", async () => {
  const staffMemberId = await createStaffMember(memory.database, { name: "Rosa" });
  const read = await readStaffMember(memory.database, staffMemberId);
  expect(read).toEqual({ id: staffMemberId, name: "Rosa", accountId: null, createdAt: expect.any(Date) });
  expect(await readStaffMember(memory.database, "01900000-0000-7000-8000-000000000000")).toBeNull();
});
