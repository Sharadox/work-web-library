import { sql, type Kysely } from "kysely";
import { copyBasePrice } from "@sharadox/work-web-library/item-base-price-copy";
import { checkText } from "@sharadox/work-web-library/value-check";
import { DESCRIPTION_MAXIMUM_LENGTH, QUANTITY_MAXIMUM } from "@sharadox/work-web-library/work";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { ChangeOrderChanges, ChangeOrderItemAdd } from "@sharadox/work-web-library/change-order/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** A change order's changes, checked: every list there, removals without repeats. */
export interface CheckedChanges {
  addItems: ChangeOrderItemAdd[];
  removeItemIds: string[];
  priceChanges: { itemId: string; unitAmount: number }[];
}

const checkAmount = (amount: number) => {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new WorkRefusal("item-amount-invalid");
};

/**
 * Checks a change order's changes without the database: descriptions (`item-description-invalid`), quantities above 0
 * with at most three decimals (`item-quantity-invalid`), whole non-negative amounts (`item-amount-invalid`), an item
 * removed and repriced or repriced twice (`change-order-conflict`), and nothing to change (`change-order-empty`).
 *
 * @example
 * const checked = checkChangeOrderChanges({ removeItemIds: [itemId] });
 */
export function checkChangeOrderChanges({
  addItems = [],
  removeItemIds = [],
  priceChanges = [],
}: ChangeOrderChanges): CheckedChanges {
  const added = addItems.map((item) => {
    const thousandths = item.quantity * 1000;
    if (
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0 ||
      item.quantity > QUANTITY_MAXIMUM ||
      Math.abs(thousandths - Math.round(thousandths)) > 1e-6
    )
      throw new WorkRefusal("item-quantity-invalid");
    if (item.unitAmount !== undefined) checkAmount(item.unitAmount);
    return {
      ...item,
      description: checkText(item.description, DESCRIPTION_MAXIMUM_LENGTH, "item-description-invalid"),
    };
  });
  priceChanges.forEach(({ unitAmount }) => checkAmount(unitAmount));
  const removed = [...new Set(removeItemIds)];
  const repriced = new Set(priceChanges.map(({ itemId }) => itemId));
  if (repriced.size < priceChanges.length || removed.some((itemId) => repriced.has(itemId)))
    throw new WorkRefusal("change-order-conflict");
  if (added.length + removed.length + priceChanges.length === 0) throw new WorkRefusal("change-order-empty");
  return { addItems: added, removeItemIds: removed, priceChanges: [...priceChanges] };
}

/**
 * Writes checked changes into a change order of `jobId` that has none: the removals, the price changes (the unit amount
 * before from the item's price, 0 when it has none), and the added items, at the end of the job, waiting for it
 * (`item_pending_change`) with their price (the given amount with `item_price_manual`, else the item type's base
 * price) and the item type's tax rate. Refuses `item-not-in-job`, `item-not-active` (canceled, or itself still
 * pending), `item-type-missing` and `item-price-missing` (an item type without a base price and no amount).
 *
 * @example
 * await writeChangeOrderChanges(transaction, { changeOrderId, jobId }, checkChangeOrderChanges(changes));
 */
export async function writeChangeOrderChanges(
  transaction: Kysely<WorkDatabase>,
  { changeOrderId, jobId }: { changeOrderId: string; jobId: string },
  { addItems, removeItemIds, priceChanges }: CheckedChanges,
): Promise<void> {
  const touched = [...removeItemIds, ...priceChanges.map(({ itemId }) => itemId)];
  const found =
    touched.length === 0
      ? []
      : await transaction
          .selectFrom("item")
          .leftJoin("item_price", "item_price.item_id", "item.id")
          .select((expression) => [
            "item.id",
            "item.job_id",
            "item_price.unit_amount",
            expression
              .or([
                expression.exists(
                  expression
                    .selectFrom("item_canceled")
                    .select("item_canceled.id")
                    .whereRef("item_canceled.item_id", "=", "item.id"),
                ),
                expression.exists(
                  expression
                    .selectFrom("item_pending_change")
                    .select("item_pending_change.id")
                    .whereRef("item_pending_change.item_id", "=", "item.id"),
                ),
              ])
              .as("inactive"),
          ])
          .where("item.id", "in", touched)
          .execute();
  const items = new Map(found.map((row) => [row.id, row]));
  for (const itemId of touched) {
    const item = items.get(itemId);
    if (item?.job_id !== jobId) throw new WorkRefusal("item-not-in-job");
    if (item.inactive) throw new WorkRefusal("item-not-active");
  }
  if (removeItemIds.length > 0)
    await transaction
      .insertInto("change_order_item_removed")
      .values(removeItemIds.map((item_id) => ({ change_order_id: changeOrderId, item_id })))
      .execute();
  if (priceChanges.length > 0)
    await transaction
      .insertInto("change_order_price_changed")
      .values(
        priceChanges.map(({ itemId, unitAmount }) => ({
          change_order_id: changeOrderId,
          item_id: itemId,
          unit_amount_before: items.get(itemId)!.unit_amount ?? 0,
          unit_amount_after: unitAmount,
        })),
      )
      .execute();
  if (addItems.length === 0) return;
  const { next } = await transaction
    .selectFrom("item")
    .select(sql<number>`coalesce(max(position) + 1, 0)`.as("next"))
    .where("job_id", "=", jobId)
    .executeTakeFirstOrThrow();
  let position = next;
  for (const item of addItems) {
    const type = await transaction
      .selectFrom("item_type")
      .leftJoin("item_type_base_price", "item_type_base_price.item_type_id", "item_type.id")
      .select(["item_type.tax_rate_id", "item_type_base_price.amount"])
      .where("item_type.id", "=", item.itemTypeId)
      .executeTakeFirst();
    if (!type) throw new WorkRefusal("item-type-missing");
    if (item.unitAmount === undefined && type.amount === null) throw new WorkRefusal("item-price-missing");
    const { id } = await transaction
      .insertInto("item")
      .values({
        job_id: jobId,
        item_type_id: item.itemTypeId,
        position: position++,
        description: item.description,
        quantity: item.quantity,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("item_pending_change")
      .values({ item_id: id, change_order_id: changeOrderId })
      .execute();
    await transaction
      .insertInto("change_order_item_added")
      .values({ item_id: id, change_order_id: changeOrderId })
      .execute();
    if (item.unitAmount === undefined) await copyBasePrice(transaction, { itemId: id });
    else {
      await transaction
        .insertInto("item_price")
        .values({ item_id: id, unit_amount: item.unitAmount, tax_rate_id: type.tax_rate_id })
        .execute();
      await transaction.insertInto("item_price_manual").values({ item_id: id }).execute();
    }
  }
}
