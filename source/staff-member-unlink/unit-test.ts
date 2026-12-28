import { afterAll, beforeAll, expect, test } from "vitest";
import { createStaffMember } from "@sharadox/work-web-library/staff-member-create";
import { readStaffMember } from "@sharadox/work-web-library/staff-member-read";
import { unlinkStaffMember } from "@sharadox/work-web-library/staff-member-unlink";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("unlinks a staff member from its Account, keeping the staff member", async () => {
  const accountId = await memory.createAccount();
  const staffMemberId = await createStaffMember(memory.database, { name: "Rosa", accountId });
  await unlinkStaffMember(memory.database, staffMemberId);
  await unlinkStaffMember(memory.database, staffMemberId);
  expect(await readStaffMember(memory.database, staffMemberId)).toMatchObject({ name: "Rosa", accountId: null });
  await expect(unlinkStaffMember(memory.database, "01900000-0000-7000-8000-000000000000")).rejects.toThrow(
    "staff-member-missing",
  );
});
