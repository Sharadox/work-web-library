import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { checkDate } from "@sharadox/work-web-library/value-check";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Sets what an hour of a staff member costs (`amount` in minor units) from `effectiveFrom` (`yyyy-mm-dd`) on, until a
 * later one: the one of that date is replaced. Throws `WorkRefusal("hourly-cost-invalid")` (not a whole amount of
 * zero or more), `"date-invalid"` or `"staff-member-missing"`.
 *
 * @example
 * await setHourlyCost(database, { staffMemberId, amount: 1500, effectiveFrom: "2027-01-01" }); // €15.00 an hour
 */
export async function setHourlyCost(
  database: Kysely<WorkDatabase>,
  { staffMemberId, amount, effectiveFrom }: { staffMemberId: string; amount: number; effectiveFrom: string },
): Promise<void> {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new WorkRefusal("hourly-cost-invalid");
  checkDate(effectiveFrom);
  await inTransaction(database, async (transaction) => {
    const staffMember = await transaction
      .selectFrom("staff_member")
      .select("id")
      .where("id", "=", staffMemberId)
      .forShare()
      .executeTakeFirst();
    if (!staffMember) throw new WorkRefusal("staff-member-missing");
    await transaction
      .insertInto("staff_member_hourly_cost")
      .values({ staff_member_id: staffMemberId, amount, effective_from: effectiveFrom })
      .onConflict((conflict) => conflict.columns(["staff_member_id", "effective_from"]).doUpdateSet({ amount }))
      .execute();
  });
}
