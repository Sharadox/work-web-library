import { sql, type Kysely } from "kysely";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Writes what a change order does to its job's items: its added items join the job (`item_pending_change` deleted),
 * its removed items are canceled (`item_canceled`), its new unit prices are written (marked `item_price_manual`).
 * Their tasks are the caller's (`applyChangeOrder` makes and cancels them; `readChangeOrder` writes this inside a
 * savepoint it rolls back, to calculate the totals after). Answers the items added and removed, in the order made.
 *
 * @example
 * const { addedItemIds, removedItemIds } = await writeChangeOrderItems(transaction, changeOrderId);
 */
export async function writeChangeOrderItems(
  transaction: Kysely<WorkDatabase>,
  changeOrderId: string,
): Promise<{ addedItemIds: string[]; removedItemIds: string[] }> {
  const ids = async (table: "change_order_item_added" | "change_order_item_removed") =>
    (
      await transaction
        .selectFrom(table)
        .select("item_id")
        .where("change_order_id", "=", changeOrderId)
        .orderBy("id")
        .execute()
    ).map(({ item_id }) => item_id);
  const addedItemIds = await ids("change_order_item_added");
  const removedItemIds = await ids("change_order_item_removed");
  await transaction.deleteFrom("item_pending_change").where("change_order_id", "=", changeOrderId).execute();
  if (removedItemIds.length > 0)
    await transaction
      .insertInto("item_canceled")
      .values(removedItemIds.map((item_id) => ({ item_id })))
      .onConflict((conflict) => conflict.column("item_id").doNothing())
      .execute();
  const repriced = await transaction
    .selectFrom("change_order_price_changed")
    .innerJoin("item", "item.id", "change_order_price_changed.item_id")
    .innerJoin("item_type", "item_type.id", "item.item_type_id")
    .select([
      "change_order_price_changed.item_id",
      "change_order_price_changed.unit_amount_after",
      "item_type.tax_rate_id",
    ])
    .where("change_order_price_changed.change_order_id", "=", changeOrderId)
    .execute();
  for (const { item_id, unit_amount_after, tax_rate_id } of repriced) {
    await transaction
      .insertInto("item_price")
      .values({ item_id, unit_amount: unit_amount_after, tax_rate_id })
      .onConflict((conflict) =>
        conflict.column("item_id").doUpdateSet({ unit_amount: sql.ref("excluded.unit_amount") }),
      )
      .execute();
    await transaction
      .insertInto("item_price_manual")
      .values({ item_id })
      .onConflict((conflict) => conflict.column("item_id").doNothing())
      .execute();
  }
  return { addedItemIds, removedItemIds };
}
