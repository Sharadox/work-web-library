import type { Kysely } from "kysely";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Deletes the items a change order would have added and that are still waiting for it (`item_pending_change`), with
 * their prices and links: for a change order rejected, withdrawn, or rewritten while a draft.
 *
 * @example
 * await deletePendingItems(transaction, changeOrderId);
 */
export async function deletePendingItems(transaction: Kysely<WorkDatabase>, changeOrderId: string): Promise<void> {
  await transaction
    .deleteFrom("item")
    .where("id", "in", (query) =>
      query.selectFrom("item_pending_change").select("item_id").where("change_order_id", "=", changeOrderId),
    )
    .execute();
}
