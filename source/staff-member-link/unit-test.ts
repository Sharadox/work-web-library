import { afterAll, beforeAll, expect, test } from "vitest";
import { readAccountStaffMember } from "@sharadox/work-web-library/account-staff-member-read";
import { createStaffMember } from "@sharadox/work-web-library/staff-member-create";
import { linkStaffMember } from "@sharadox/work-web-library/staff-member-link";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const MISSING = "01900000-0000-7000-8000-000000000000";

test("links a staff member to one Account, once each way", async () => {
  const staffMemberId = await createStaffMember(memory.database, { name: "Rosa" });
  const other = await createStaffMember(memory.database, { name: "Rui" });
  const accountId = await memory.createAccount();
  const otherAccount = await memory.createAccount();
  await linkStaffMember(memory.database, { staffMemberId, accountId });
  await linkStaffMember(memory.database, { staffMemberId, accountId });
  expect(await readAccountStaffMember(memory.database, accountId)).toMatchObject({ id: staffMemberId, accountId });
  await expect(linkStaffMember(memory.database, { staffMemberId, accountId: otherAccount })).rejects.toThrow(
    "staff-member-linked",
  );
  await expect(linkStaffMember(memory.database, { staffMemberId: other, accountId })).rejects.toThrow("account-taken");
  await expect(linkStaffMember(memory.database, { staffMemberId: MISSING, accountId })).rejects.toThrow(
    "staff-member-missing",
  );
});
