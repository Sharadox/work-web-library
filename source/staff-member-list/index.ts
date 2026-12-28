import { sql, type Kysely } from "kysely";
import { selectStaffMembers, toStaffMember } from "@sharadox/work-web-library/staff-member";
import type { StaffMember } from "@sharadox/work-web-library/staff-member/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Every staff member (a company has few), in alphabetical order of their names, case aside.
 *
 * @example
 * const staffMembers = await listStaffMembers(database);
 */
export async function listStaffMembers(database: Kysely<WorkDatabase>): Promise<StaffMember[]> {
  const rows = await selectStaffMembers(database)
    .orderBy(sql`lower(staff_member.name)`)
    .orderBy("staff_member.id")
    .execute();
  return rows.map(toStaffMember);
}
