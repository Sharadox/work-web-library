import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { copyBasePrice } from "@sharadox/work-web-library/item-base-price-copy";
import { lockItem } from "@sharadox/work-web-library/item-lock";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * "Reset to Base Price": takes away an item's manual price and copies its type's base price and tax rate again (the
 * item has no price when its type has none). Refuses `item-missing`, `job-canceled`, `job-closed`, `item-canceled`
 * and `item-accepted`.
 *
 * @example
 * await resetItemPrice(database, itemId);
 */
export async function resetItemPrice(database: Kysely<WorkDatabase>, itemId: string): Promise<void> {
  return inTransaction(database, async (transaction) => {
    await lockItem(transaction, itemId);
    await transaction.deleteFrom("item_price_manual").where("item_id", "=", itemId).execute();
    await copyBasePrice(transaction, { itemId });
  });
}
