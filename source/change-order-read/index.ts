import { sql, type Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { multiplyMoney } from "@sharadox/money-web-library/money-multiply";
import { subtractMoney } from "@sharadox/money-web-library/money-subtract";
import { selectApprovals, toApprovalSummary } from "@sharadox/work-web-library/approval-select";
import { writeChangeOrderItems } from "@sharadox/work-web-library/change-order-item-write";
import { readJobTotal } from "@sharadox/work-web-library/job-total-read";
import { readMoney } from "@sharadox/work-web-library/money-read";
import type { Money } from "@sharadox/money-web-library/money/type";
import type { ChangeOrder } from "@sharadox/work-web-library/change-order/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * The job's total now and as it would be with the change order's items written, inside a savepoint rolled back at
 * once, so nothing changes.
 */
async function simulateTotals(
  database: Kysely<WorkDatabase>,
  jobId: string,
  changeOrderId: string,
  options: Pick<WorkOptions, "currency" | "pricesIncludeTax" | "taxRounding">,
): Promise<[Money | null, Money | null]> {
  return inTransaction(database, async (transaction) => {
    await sql`savepoint change_order_read`.execute(transaction);
    try {
      const before = await readJobTotal(transaction, jobId, options);
      await writeChangeOrderItems(transaction, changeOrderId);
      return [before, await readJobTotal(transaction, jobId, options)];
    } finally {
      await sql`rollback to savepoint change_order_read`.execute(transaction);
    }
  });
}

/**
 * One change order with its changes (each line's quantity × unit amount) and the job's exact total before and after
 * it (`calculateJobTotals`: discounts and tax included): today's and with its items written (inside a savepoint
 * rolled back, so reading changes nothing) while it isn't applied, else those kept when it was applied. A total is
 * null while an active item has no price. Null when there is no such change order. A rejected or withdrawn change
 * order lists no added items (they were deleted).
 *
 * @example
 * const changeOrder = await readChangeOrder(database, changeOrderId, workOptions);
 * changeOrder?.difference; // { amount: 12598, currency: "EUR" }
 */
export async function readChangeOrder(
  database: Kysely<WorkDatabase>,
  changeOrderId: string,
  options: Pick<WorkOptions, "currency" | "pricesIncludeTax" | "taxRounding">,
): Promise<ChangeOrder | null> {
  const { currency } = options;
  const changeOrder = await database
    .selectFrom("change_order")
    .innerJoin("change_order_approval", "change_order_approval.change_order_id", "change_order.id")
    .select((expression) => [
      "change_order.job_id",
      "change_order.number",
      "change_order_approval.approval_id",
      expression
        .exists(
          expression
            .selectFrom("change_order_applied")
            .select("change_order_applied.id")
            .whereRef("change_order_applied.change_order_id", "=", "change_order.id"),
        )
        .as("applied"),
      expression
        .selectFrom("change_order_applied")
        .innerJoin(
          "change_order_applied_total_before",
          "change_order_applied_total_before.change_order_applied_id",
          "change_order_applied.id",
        )
        .select("change_order_applied_total_before.amount")
        .whereRef("change_order_applied.change_order_id", "=", "change_order.id")
        .as("applied_total_before"),
      expression
        .selectFrom("change_order_applied")
        .innerJoin(
          "change_order_applied_total_after",
          "change_order_applied_total_after.change_order_applied_id",
          "change_order_applied.id",
        )
        .select("change_order_applied_total_after.amount")
        .whereRef("change_order_applied.change_order_id", "=", "change_order.id")
        .as("applied_total_after"),
    ])
    .where("change_order.id", "=", changeOrderId)
    .executeTakeFirst();
  if (!changeOrder) return null;
  const money = (value: string | number | null) => readMoney(value ?? 0, currency);
  const line = (quantity: string | number, unitAmount: string | number | null) =>
    multiplyMoney(money(unitAmount), quantity);
  const [approval, added, removed, repriced] = await Promise.all([
    selectApprovals(database).where("approval.id", "=", changeOrder.approval_id).executeTakeFirstOrThrow(),
    database
      .selectFrom("change_order_item_added")
      .innerJoin("item", "item.id", "change_order_item_added.item_id")
      .innerJoin("item_price", "item_price.item_id", "item.id")
      .leftJoin("item_price_manual", "item_price_manual.item_id", "item.id")
      .select([
        "item.id",
        "item.item_type_id",
        "item.description",
        "item.quantity",
        "item_price.unit_amount",
        "item_price_manual.id as manual",
      ])
      .where("change_order_item_added.change_order_id", "=", changeOrderId)
      .orderBy("item.position")
      .execute(),
    database
      .selectFrom("change_order_item_removed")
      .innerJoin("item", "item.id", "change_order_item_removed.item_id")
      .leftJoin("item_price", "item_price.item_id", "item.id")
      .select(["item.id", "item.description", "item.quantity", "item_price.unit_amount"])
      .where("change_order_item_removed.change_order_id", "=", changeOrderId)
      .orderBy("item.position")
      .execute(),
    database
      .selectFrom("change_order_price_changed")
      .innerJoin("item", "item.id", "change_order_price_changed.item_id")
      .select([
        "item.id",
        "item.description",
        "item.quantity",
        "change_order_price_changed.unit_amount_before",
        "change_order_price_changed.unit_amount_after",
      ])
      .where("change_order_price_changed.change_order_id", "=", changeOrderId)
      .orderBy("item.position")
      .execute(),
  ]);
  const addedItems = added.map((row) => ({
    itemId: row.id,
    itemTypeId: row.item_type_id,
    description: row.description,
    quantity: Number(row.quantity),
    unitAmount: money(row.unit_amount),
    manual: row.manual !== null,
    lineAmount: line(row.quantity, row.unit_amount),
  }));
  const removedItems = removed.map((row) => ({
    itemId: row.id,
    description: row.description,
    quantity: Number(row.quantity),
    unitAmount: money(row.unit_amount),
    lineAmount: line(row.quantity, row.unit_amount),
  }));
  const repricedItems = repriced.map((row) => ({
    itemId: row.id,
    description: row.description,
    quantity: Number(row.quantity),
    unitAmountBefore: money(row.unit_amount_before),
    unitAmountAfter: money(row.unit_amount_after),
    lineAmountBefore: line(row.quantity, row.unit_amount_before),
    lineAmountAfter: line(row.quantity, row.unit_amount_after),
  }));
  const kept = (amount: string | number | null) => (amount === null ? null : money(amount));
  const [totalBefore, totalAfter] = changeOrder.applied
    ? [kept(changeOrder.applied_total_before), kept(changeOrder.applied_total_after)]
    : await simulateTotals(database, changeOrder.job_id, changeOrderId, options);
  const summary = toApprovalSummary(approval);
  return {
    id: changeOrderId,
    jobId: changeOrder.job_id,
    number: changeOrder.number,
    approvalId: changeOrder.approval_id,
    title: summary.title,
    state: summary.state,
    applied: Boolean(changeOrder.applied),
    addedItems,
    removedItems,
    repricedItems,
    totalBefore,
    totalAfter,
    difference: totalBefore && totalAfter ? subtractMoney(totalAfter, totalBefore) : null,
  };
}
