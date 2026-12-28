import { sql, type Kysely } from "kysely";
import { readMoney } from "@sharadox/work-web-library/money-read";
import type { HourlyCost } from "@sharadox/work-web-library/staff-member/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * A staff member's hourly costs, the oldest first, in the company's currency.
 *
 * @example
 * const costs = await listHourlyCosts(database, staffMemberId, options);
 */
export async function listHourlyCosts(
  database: Kysely<WorkDatabase>,
  staffMemberId: string,
  { currency }: Pick<WorkOptions, "currency">,
): Promise<HourlyCost[]> {
  const rows = await database
    .selectFrom("staff_member_hourly_cost")
    .select([
      "id",
      "staff_member_id",
      "amount",
      sql<string>`to_char(effective_from, 'YYYY-MM-DD')`.as("effective_from"),
    ])
    .where("staff_member_id", "=", staffMemberId)
    .orderBy("staff_member_hourly_cost.effective_from")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    staffMemberId: row.staff_member_id,
    amount: readMoney(row.amount, currency),
    effectiveFrom: row.effective_from,
  }));
}
