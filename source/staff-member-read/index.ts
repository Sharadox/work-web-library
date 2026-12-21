import type { Kysely } from "kysely";
import { selectStaffMembers, toStaffMember } from "@sharadox/work-web-library/staff-member";
import type { StaffMember } from "@sharadox/work-web-library/staff-member/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * One staff member with its Account, or null when there is none of that id.
 *
 * @example
 * const staffMember = await readStaffMember(database, staffMemberId);
 */
export async function readStaffMember(
  database: Kysely<WorkDatabase>,
  staffMemberId: string,
): Promise<StaffMember | null> {
  const row = await selectStaffMembers(database).where("staff_member.id", "=", staffMemberId).executeTakeFirst();
  return row ? toStaffMember(row) : null;
}
