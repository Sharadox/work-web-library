import type { Kysely } from "kysely";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { StaffMember } from "@sharadox/work-web-library/staff-member/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** The longest staff member name. */
export const STAFF_MEMBER_NAME_MAXIMUM_LENGTH = 200;

/**
 * A staff member's name, trimmed, or `WorkRefusal("staff-member-name-invalid")` when empty or longer than 200.
 *
 * @example
 * normalizeStaffMemberName(" Rosa Silva "); // "Rosa Silva"
 */
export function normalizeStaffMemberName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > STAFF_MEMBER_NAME_MAXIMUM_LENGTH)
    throw new WorkRefusal("staff-member-name-invalid");
  return trimmed;
}

/**
 * The query reading staff members as `StaffMember`s (with their Account), for the read and list functions to narrow.
 *
 * @example
 * const rows = await selectStaffMembers(database).where("staff_member.id", "=", staffMemberId).execute();
 */
export function selectStaffMembers(database: Kysely<WorkDatabase>) {
  return database
    .selectFrom("staff_member")
    .leftJoin("staff_member_account", "staff_member_account.staff_member_id", "staff_member.id")
    .select(["staff_member.id", "staff_member.name", "staff_member.created_at", "staff_member_account.account_id"]);
}

/**
 * A row of `selectStaffMembers` as a `StaffMember`.
 *
 * @example
 * const staffMembers = rows.map(toStaffMember);
 */
export function toStaffMember(row: {
  id: string;
  name: string;
  created_at: Date;
  account_id: string | null;
}): StaffMember {
  return { id: row.id, name: row.name, accountId: row.account_id, createdAt: row.created_at };
}
