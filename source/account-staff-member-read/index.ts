import type { Kysely } from "kysely";
import { selectStaffMembers, toStaffMember } from "@sharadox/work-web-library/staff-member";
import type { StaffMember } from "@sharadox/work-web-library/staff-member/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * The staff member an Account is linked to (the person signed in, for their timer and their own time), or null.
 *
 * @example
 * const staffMember = await readAccountStaffMember(database, access.accountId);
 */
export async function readAccountStaffMember(
  database: Kysely<WorkDatabase>,
  accountId: string,
): Promise<StaffMember | null> {
  const row = await selectStaffMembers(database)
    .where("staff_member_account.account_id", "=", accountId)
    .executeTakeFirst();
  return row ? toStaffMember(row) : null;
}
