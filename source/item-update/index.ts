import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockItem } from "@sharadox/work-web-library/item-lock";
import { checkQuantity, checkText } from "@sharadox/work-web-library/value-check";
import { DESCRIPTION_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Changes an item's description and quantity, all or nothing; anything left out stays. Refuses
 * `description-invalid`, `quantity-invalid`, `item-missing`, `job-canceled`, `job-closed`, `item-canceled` and
 * `item-accepted` (its job's quotation is accepted: a change order changes it).
 *
 * @example
 * await updateItem(database, { itemId, quantity: 3 });
 */
export async function updateItem(
  database: Kysely<WorkDatabase>,
  { itemId, description, quantity }: { itemId: string; description?: string; quantity?: number },
): Promise<void> {
  const values = {
    ...(description === undefined
      ? {}
      : { description: checkText(description, DESCRIPTION_MAXIMUM_LENGTH, "description-invalid") }),
    ...(quantity === undefined ? {} : { quantity: checkQuantity(quantity) }),
  };
  return inTransaction(database, async (transaction) => {
    await lockItem(transaction, itemId);
    if (Object.keys(values).length > 0)
      await transaction.updateTable("item").set(values).where("id", "=", itemId).execute();
  });
}
