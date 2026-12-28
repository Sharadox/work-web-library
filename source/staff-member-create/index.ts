import type { Kysely } from "kysely";
import { databaseErrorCode } from "@sharadox/database-web-library/database-error-code";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { normalizeStaffMemberName } from "@sharadox/work-web-library/staff-member";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Creates a staff member and returns its id: `name` is the Account's Name, copied by the platform (or typed, for
 * someone without an Account), linked to `accountId` when given. Throws `WorkRefusal("staff-member-name-invalid")` or
 * `"account-taken"` (the Account has another staff member).
 *
 * @example
 * const staffMemberId = await createStaffMember(database, { name: account.name, accountId: account.id });
 */
export async function createStaffMember(
  database: Kysely<WorkDatabase>,
  { name, accountId }: { name: string; accountId?: string },
): Promise<string> {
  const normalized = normalizeStaffMemberName(name);
  return inTransaction(database, async (transaction) => {
    const { id } = await transaction
      .insertInto("staff_member")
      .values({ name: normalized })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (accountId) {
      try {
        await transaction
          .insertInto("staff_member_account")
          .values({ staff_member_id: id, account_id: accountId })
          .execute();
      } catch (error) {
        if (databaseErrorCode(error) === "23505") throw new WorkRefusal("account-taken");
        throw error;
      }
    }
    return id;
  });
}
