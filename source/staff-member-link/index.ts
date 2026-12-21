import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Links a staff member to an Account (the person who signs in as it records their own time). Linking the same pair
 * again changes nothing. Throws `WorkRefusal("staff-member-missing")`, `"staff-member-linked"` (it has another
 * Account) or `"account-taken"` (the Account has another staff member).
 *
 * @example
 * await linkStaffMember(database, { staffMemberId, accountId });
 */
export function linkStaffMember(
  database: Kysely<WorkDatabase>,
  { staffMemberId, accountId }: { staffMemberId: string; accountId: string },
): Promise<void> {
  return inTransaction(database, async (transaction) => {
    const staffMember = await transaction
      .selectFrom("staff_member")
      .select("id")
      .where("id", "=", staffMemberId)
      .forUpdate()
      .executeTakeFirst();
    if (!staffMember) throw new WorkRefusal("staff-member-missing");
    const links = await transaction
      .selectFrom("staff_member_account")
      .select(["staff_member_id", "account_id"])
      .where((expression) =>
        expression.or([expression("staff_member_id", "=", staffMemberId), expression("account_id", "=", accountId)]),
      )
      .execute();
    if (links.some((link) => link.staff_member_id === staffMemberId && link.account_id === accountId)) return;
    if (links.some((link) => link.staff_member_id === staffMemberId)) throw new WorkRefusal("staff-member-linked");
    if (links.length > 0) throw new WorkRefusal("account-taken");
    await transaction
      .insertInto("staff_member_account")
      .values({ staff_member_id: staffMemberId, account_id: accountId })
      .execute();
  });
}
