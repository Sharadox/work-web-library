import { afterAll, beforeAll, expect, test } from "vitest";
import { readAccountStaffMember } from "@sharadox/work-web-library/account-staff-member-read";
import { createStaffMember } from "@sharadox/work-web-library/staff-member-create";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("reads the staff member an Account is linked to, or null", async () => {
  const accountId = await memory.createAccount();
  expect(await readAccountStaffMember(memory.database, accountId)).toBeNull();
  const staffMemberId = await createStaffMember(memory.database, { name: "Rosa", accountId });
  expect(await readAccountStaffMember(memory.database, accountId)).toMatchObject({ id: staffMemberId, name: "Rosa" });
});
