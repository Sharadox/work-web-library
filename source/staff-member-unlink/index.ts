import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Unlinks a staff member from its Account, keeping the staff member, its name and its time. Unlinking one without an
 * Account changes nothing. Throws `WorkRefusal("staff-member-missing")`.
 *
 * @example
 * await unlinkStaffMember(database, staffMemberId);
 */
export function unlinkStaffMember(database: Kysely<WorkDatabase>, staffMemberId: string): Promise<void> {
  return inTransaction(database, async (transaction) => {
    const staffMember = await transaction
      .selectFrom("staff_member")
      .select("id")
      .where("id", "=", staffMemberId)
      .executeTakeFirst();
    if (!staffMember) throw new WorkRefusal("staff-member-missing");
    await transaction.deleteFrom("staff_member_account").where("staff_member_id", "=", staffMemberId).execute();
  });
}
