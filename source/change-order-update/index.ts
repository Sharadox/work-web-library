import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { normalizeTypedText } from "@sharadox/work-web-library/approval";
import { lockApproval } from "@sharadox/work-web-library/approval-lock";
import { checkApprovalTransition } from "@sharadox/work-web-library/approval-state";
import { findChangeOrder } from "@sharadox/work-web-library/change-order-find";
import { lockChangeableJob } from "@sharadox/work-web-library/change-order-job-lock";
import { deletePendingItems } from "@sharadox/work-web-library/change-order-pending-delete";
import { checkChangeOrderChanges, writeChangeOrderChanges } from "@sharadox/work-web-library/change-order-write";
import { TITLE_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { ChangeOrderUpdate } from "@sharadox/work-web-library/change-order/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Changes a change order while its approval is a draft, all or nothing: each list given replaces the old one (added
 * items are made again), one left out stays, and the title is its approval's. Refuses `change-order-missing`,
 * `approval-not-draft`, `job-canceled` and the refusals of `createChangeOrder`.
 *
 * @example
 * await updateChangeOrder(database, { changeOrderId, priceChanges: [{ itemId, unitAmount: 5500 }] });
 */
export async function updateChangeOrder(
  database: Kysely<WorkDatabase>,
  { changeOrderId, title, addItems, removeItemIds, priceChanges }: ChangeOrderUpdate,
): Promise<void> {
  const typedTitle =
    title === undefined ? undefined : normalizeTypedText(title, TITLE_MAXIMUM_LENGTH, "approval-title-invalid");
  return inTransaction(database, async (transaction) => {
    const changeOrder = await findChangeOrder(transaction, changeOrderId);
    const approval = await lockApproval(transaction, changeOrder.approvalId);
    if (checkApprovalTransition(approval.state, "send")) throw new WorkRefusal("approval-not-draft");
    await lockChangeableJob(transaction, changeOrder.jobId);
    const keptAdds =
      addItems ??
      (
        await transaction
          .selectFrom("change_order_item_added")
          .innerJoin("item", "item.id", "change_order_item_added.item_id")
          .innerJoin("item_price", "item_price.item_id", "item.id")
          .leftJoin("item_price_manual", "item_price_manual.item_id", "item.id")
          .select([
            "item.item_type_id",
            "item.description",
            "item.quantity",
            "item_price.unit_amount",
            "item_price_manual.id as manual",
          ])
          .where("change_order_item_added.change_order_id", "=", changeOrderId)
          .orderBy("item.position")
          .execute()
      ).map((row) => ({
        itemTypeId: row.item_type_id,
        description: row.description,
        quantity: Number(row.quantity),
        ...(row.manual === null ? {} : { unitAmount: Number(row.unit_amount) }),
      }));
    const keptRemovals =
      removeItemIds ??
      (
        await transaction
          .selectFrom("change_order_item_removed")
          .select("item_id")
          .where("change_order_id", "=", changeOrderId)
          .orderBy("id")
          .execute()
      ).map(({ item_id }) => item_id);
    const keptPrices =
      priceChanges ??
      (
        await transaction
          .selectFrom("change_order_price_changed")
          .select(["item_id", "unit_amount_after"])
          .where("change_order_id", "=", changeOrderId)
          .orderBy("id")
          .execute()
      ).map((row) => ({ itemId: row.item_id, unitAmount: Number(row.unit_amount_after) }));
    const checked = checkChangeOrderChanges({
      addItems: keptAdds,
      removeItemIds: keptRemovals,
      priceChanges: keptPrices,
    });
    if (typedTitle !== undefined)
      await transaction.updateTable("approval").set({ title: typedTitle }).where("id", "=", approval.id).execute();
    await deletePendingItems(transaction, changeOrderId);
    await transaction.deleteFrom("change_order_item_removed").where("change_order_id", "=", changeOrderId).execute();
    await transaction.deleteFrom("change_order_price_changed").where("change_order_id", "=", changeOrderId).execute();
    await writeChangeOrderChanges(transaction, { changeOrderId, jobId: changeOrder.jobId }, checked);
  });
}
