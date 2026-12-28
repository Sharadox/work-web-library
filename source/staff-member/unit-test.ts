import { expect, test } from "vitest";
import { normalizeStaffMemberName, STAFF_MEMBER_NAME_MAXIMUM_LENGTH } from "@sharadox/work-web-library/staff-member";

test("a staff member's name is trimmed and from 1 to 200 characters", () => {
  expect(STAFF_MEMBER_NAME_MAXIMUM_LENGTH).toBe(200);
  expect(normalizeStaffMemberName("  Rosa Silva ")).toBe("Rosa Silva");
  expect(() => normalizeStaffMemberName("   ")).toThrow("staff-member-name-invalid");
  expect(() => normalizeStaffMemberName("a".repeat(201))).toThrow("staff-member-name-invalid");
});
