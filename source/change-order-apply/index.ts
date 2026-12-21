import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { writeChangeOrderItems } from "@sharadox/work-web-library/change-order-item-write";
import { deliverCompleteJob } from "@sharadox/work-web-library/job-complete-deliver";
import { readJobTotal } from "@sharadox/work-web-library/job-total-read";
import { createItemTasks } from "@sharadox/work-web-library/item-task-create";
import { writeTaskCancel } from "@sharadox/work-web-library/task-cancel-write";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { ChangeOrderApplied, ChangeOrderApplyOptions } from "@sharadox/work-web-library/change-order/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Applies a change order, all or nothing (approving its approval calls it, in the same transaction): its items change
 * (`writeChangeOrderItems`: added ones join the job, removed ones are canceled, new unit prices written), the removed
 * items' open tasks are canceled as canceling a task does (holds deleted), the added items get their tasks from their
 * types' templates (`createItemTasks`), `change_order_applied` is written with the job's total before and after
 * (`change_order_applied_total_before`, `_after`, each kept while no active item lacks a price), the job is delivered
 * when nothing is left to do (`deliverCompleteJob`), then `options.onApplied` runs in the same transaction (payment
 * requests, commissions). Answers what it did. Refuses `change-order-missing` and `change-order-applied`.
 *
 * @example
 * const { createdTaskIds, jobDelivered } = await applyChangeOrder(transaction, changeOrderId, { ...workOptions, onApplied });
 */
export async function applyChangeOrder(
  database: Kysely<WorkDatabase>,
  changeOrderId: string,
  options: ChangeOrderApplyOptions,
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
    const jobId = changeOrder.job_id;
    const totalBefore = await readJobTotal(transaction, jobId, options);
    const { addedItemIds, removedItemIds } = await writeChangeOrderItems(transaction, changeOrderId);
    if (removedItemIds.length > 0) {
      const removedTasks = await transaction
        .selectFrom("task_item")
        .select("task_id")
        .where("item_id", "in", removedItemIds)
        .execute();
      await writeTaskCancel(
        transaction,
        removedTasks.map(({ task_id }) => task_id),
      );
    }
    const createdTaskIds: string[] = [];
    for (const itemId of addedItemIds) createdTaskIds.push(...(await createItemTasks(transaction, itemId)));
    const { id: appliedId } = await transaction
      .insertInto("change_order_applied")
      .values({ change_order_id: changeOrderId })
      .returning("id")
      .executeTakeFirstOrThrow();
    const totalAfter = await readJobTotal(transaction, jobId, options);
    for (const [table, total] of [
      ["change_order_applied_total_before", totalBefore],
      ["change_order_applied_total_after", totalAfter],
    ] as const)
      if (total)
        await transaction
          .insertInto(table)
          .values({ change_order_applied_id: appliedId, amount: total.amount })
          .execute();
    const jobDelivered = await deliverCompleteJob(transaction, jobId);
    const applied = { changeOrderId, jobId, addedItemIds, removedItemIds, createdTaskIds, jobDelivered };
    await options.onApplied?.(transaction, applied);
    return applied;
  });
}
