import { afterAll, beforeAll, expect, test } from "vitest";
import { createStaffMember } from "@sharadox/work-web-library/staff-member-create";
import { readStaffMember } from "@sharadox/work-web-library/staff-member-read";
import { updateStaffMember } from "@sharadox/work-web-library/staff-member-update";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("renames a staff member", async () => {
  const staffMemberId = await createStaffMember(memory.database, { name: "Rosa" });
  await updateStaffMember(memory.database, { staffMemberId, name: "Rosa Silva " });
  expect(await readStaffMember(memory.database, staffMemberId)).toMatchObject({ name: "Rosa Silva" });
  await expect(updateStaffMember(memory.database, { staffMemberId, name: " " })).rejects.toThrow(
    "staff-member-name-invalid",
  );
  await expect(
    updateStaffMember(memory.database, { staffMemberId: "01900000-0000-7000-8000-000000000000", name: "Ana" }),
  ).rejects.toThrow("staff-member-missing");
});
