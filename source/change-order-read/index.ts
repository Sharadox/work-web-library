import type { Kysely } from "kysely";
import { addMoney } from "@sharadox/money-web-library/money-add";
import { multiplyMoney } from "@sharadox/money-web-library/money-multiply";
import { subtractMoney } from "@sharadox/money-web-library/money-subtract";
import { sumMoney } from "@sharadox/money-web-library/money-sum";
import { selectApprovals, toApprovalSummary } from "@sharadox/work-web-library/approval-select";
import { readMoney } from "@sharadox/work-web-library/money-read";
import type { ChangeOrder } from "@sharadox/work-web-library/change-order/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * One change order with its changes and what they do to the sum of the job's lines (quantity × unit amount, rounded
 * half up per line, before discounts and tax), or null when there is none. The exact totals with discounts and tax
 * come from the job's totals (`calculateJobTotals`). A rejected or withdrawn change order lists no added items (they
 * were deleted).
 *
 * @example
 * const changeOrder = await readChangeOrder(database, changeOrderId, { currency: "EUR" });
 * changeOrder?.difference; // { amount: 13998, currency: "EUR" }
 */
export async function readChangeOrder(
  database: Kysely<WorkDatabase>,
  changeOrderId: string,
  { currency }: Pick<WorkOptions, "currency">,
): Promise<ChangeOrder | null> {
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
    ])
    .where("change_order.id", "=", changeOrderId)
    .executeTakeFirst();
  if (!changeOrder) return null;
  const money = (value: string | number | null) => readMoney(value ?? 0, currency);
  const line = (quantity: string | number, unitAmount: string | number | null) =>
    multiplyMoney(money(unitAmount), quantity);
  const [approval, added, removed, repriced, active] = await Promise.all([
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
    database
      .selectFrom("item")
      .leftJoin("item_price", "item_price.item_id", "item.id")
      .select(["item.quantity", "item_price.unit_amount"])
      .where("item.job_id", "=", changeOrder.job_id)
      .where((expression) =>
        expression.not(
          expression.or([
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
          ]),
        ),
      )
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
  const difference = subtractMoney(
    sumMoney(
      [
        ...addedItems.map(({ lineAmount }) => lineAmount),
        ...repricedItems.map(({ lineAmountBefore, lineAmountAfter }) =>
          subtractMoney(lineAmountAfter, lineAmountBefore),
        ),
      ],
      currency,
    ),
    sumMoney(
      removedItems.map(({ lineAmount }) => lineAmount),
      currency,
    ),
  );
  const current = sumMoney(
    active.map((row) => line(row.quantity, row.unit_amount)),
    currency,
  );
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
    totalBefore: changeOrder.applied ? subtractMoney(current, difference) : current,
    totalAfter: changeOrder.applied ? current : addMoney(current, difference),
    difference,
  };
}
