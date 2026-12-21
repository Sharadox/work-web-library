import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockItem } from "@sharadox/work-web-library/item-lock";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Cancels an item before its job's quotation is accepted (`item_canceled`): it stays in the job's history but leaves
 * the next quotation (after acceptance, a change order removes it). Refuses `item-missing`, `job-canceled`,
 * `job-closed`, `item-canceled` and `item-accepted`.
 *
 * @example
 * await cancelItem(database, itemId);
 */
export async function cancelItem(database: Kysely<WorkDatabase>, itemId: string): Promise<void> {
  return inTransaction(database, async (transaction) => {
    await lockItem(transaction, itemId);
    await transaction.insertInto("item_canceled").values({ item_id: itemId }).execute();
  });
}
