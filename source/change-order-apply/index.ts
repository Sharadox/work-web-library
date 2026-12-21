import { sql, type Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { ChangeOrderApplied, ChangeOrderApplyOptions } from "@sharadox/work-web-library/change-order/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Applies a change order, all or nothing (approving its approval calls it, in the same transaction): its added items
 * join the job (`item_pending_change` deleted), its removed items are canceled (`item_canceled`) with their open tasks
 * (`task_canceled`), its new unit prices are written (and marked `item_price_manual`), `change_order_applied` is
 * written, then `options.onApplied` runs in the same transaction (the platform creates the added items' tasks there,
 * adjusts the payment requests and recomputes the commission, from `calculateJobTotals`). Answers what it did.
 * Refuses `change-order-missing` and `change-order-applied`.
 *
 * @example
 * await applyChangeOrder(transaction, changeOrderId, { onApplied: async (transaction, applied) => createItemTasks(transaction, applied.addedItemIds) });
 */
export async function applyChangeOrder(
  database: Kysely<WorkDatabase>,
  changeOrderId: string,
  options: ChangeOrderApplyOptions = {},
): Promise<ChangeOrderApplied> {
  return inTransaction(database, async (transaction) => {
    const changeOrder = await transaction
      .selectFrom("change_order")
      .select((expression) => [
        "change_order.job_id",
        expression
          .exists(
            expression
              .selectFrom("change_order_applied")
              .select("change_order_applied.id")
              .whereRef("change_order_applied.change_order_id", "=", "change_order.id"),
          )
          .as("applied"),
      ])
      .where("change_order.id", "=", changeOrderId)
      .forUpdate()
      .executeTakeFirst();
    if (!changeOrder) throw new WorkRefusal("change-order-missing");
    if (changeOrder.applied) throw new WorkRefusal("change-order-applied");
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
    if (removedItemIds.length > 0) {
      await transaction
        .insertInto("item_canceled")
        .values(removedItemIds.map((item_id) => ({ item_id })))
        .onConflict((conflict) => conflict.column("item_id").doNothing())
        .execute();
      await transaction
        .insertInto("task_canceled")
        .columns(["task_id"])
        .expression((expression) =>
          expression
            .selectFrom("task_item")
            .innerJoin("task_open", "task_open.task_id", "task_item.task_id")
            .select("task_item.task_id")
            .where("task_item.item_id", "in", removedItemIds),
        )
        .onConflict((conflict) => conflict.column("task_id").doNothing())
        .execute();
    }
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
    await transaction.insertInto("change_order_applied").values({ change_order_id: changeOrderId }).execute();
    const applied = { changeOrderId, jobId: changeOrder.job_id, addedItemIds, removedItemIds };
    await options.onApplied?.(transaction, applied);
    return applied;
  });
}
