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

test("creates a staff member, linked to an Account or not", async () => {
  const accountId = await memory.createAccount();
  const linked = await createStaffMember(memory.database, { name: " Rosa ", accountId });
  const unlinked = await createStaffMember(memory.database, { name: "Rui" });
  expect(await readStaffMember(memory.database, linked)).toMatchObject({ id: linked, name: "Rosa", accountId });
  expect(await readStaffMember(memory.database, unlinked)).toMatchObject({ name: "Rui", accountId: null });
  await expect(createStaffMember(memory.database, { name: "Ana", accountId })).rejects.toThrow("account-taken");
  await expect(createStaffMember(memory.database, { name: "" })).rejects.toThrow("staff-member-name-invalid");
});

test("passes on a database error it doesn't expect", async () => {
  await expect(
    createStaffMember(memory.database, { name: "Ana", accountId: "01900000-0000-7000-8000-000000000000" }),
  ).rejects.toThrow("staff_member_account_account_id_fkey");
});
