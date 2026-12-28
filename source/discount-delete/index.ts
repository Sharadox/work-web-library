import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockDiscount } from "@sharadox/work-web-library/discount-lock";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Deletes a discount. Refuses `discount-missing` and what changing its item or job refuses (`item-accepted`,
 * `job-accepted`, `job-canceled`…).
 *
 * @example
 * await deleteDiscount(database, discountId);
 */
export async function deleteDiscount(database: Kysely<WorkDatabase>, discountId: string): Promise<void> {
  return inTransaction(database, async (transaction) => {
    await lockDiscount(transaction, discountId);
    await transaction.deleteFrom("discount").where("id", "=", discountId).execute();
  });
}
