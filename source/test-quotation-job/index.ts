import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { TestDiscount, TestJob, TestJobInput } from "@sharadox/work-web-library/test-quotation-job/type";

const UNIT_TABLES = {
  piece: "item_type_unit_piece",
  meter: "item_type_unit_meter",
  "square-meter": "item_type_unit_square_meter",
} as const;

/** The id of the tax rate with these basis points, made when missing. */
async function taxRate(transaction: Kysely<WorkDatabase>, basisPoints: number): Promise<string> {
  const identifier = `rate-${basisPoints}`;
  const found = await transaction
    .selectFrom("tax_rate")
    .select("id")
    .where("identifier", "=", identifier)
    .executeTakeFirst();
  if (found) return found.id;
  const { id } = await transaction
    .insertInto("tax_rate")
    .values({ identifier, basis_points: basisPoints })
    .returning("id")
    .executeTakeFirstOrThrow();
  return id;
}

/** Writes a discount on an item or on the job, with its kind. */
async function addDiscount(
  transaction: Kysely<WorkDatabase>,
  discount: TestDiscount,
  target: { item_id: string } | { job_id: string },
) {
  const { id } = await transaction
    .insertInto("discount")
    .values({ description: discount.description })
    .returning("id")
    .executeTakeFirstOrThrow();
  if ("item_id" in target)
    await transaction
      .insertInto("discount_item")
      .values({ discount_id: id, ...target })
      .execute();
  else
    await transaction
      .insertInto("discount_job")
      .values({ discount_id: id, ...target })
      .execute();
  if ("basisPoints" in discount)
    await transaction
      .insertInto("discount_percentage")
      .values({ discount_id: id, basis_points: discount.basisPoints })
      .execute();
  else await transaction.insertInto("discount_amount").values({ discount_id: id, amount: discount.amount }).execute();
}

/**
 * Makes a job with its items, prices, units, discounts and facts directly in the tables, for the quotation and
 * total tests (an item type per item, tax rates by basis points).
 *
 * @example
 * const { jobId, itemIds } = await createTestQuotationJob(memory.database, {
 *   items: [{ description: "Sofá", quantity: 1, unitAmount: 85000 }],
 * });
 */
export async function createTestQuotationJob(
  database: Kysely<WorkDatabase>,
  { items, discounts = [], clientPartyId = randomUUID(), canceled = false }: TestJobInput,
): Promise<TestJob> {
  return inTransaction(database, async (transaction) => {
    const { id: jobId } = await transaction
      .insertInto("job")
      .values({ client_party_id: clientPartyId, number: `T-${randomUUID().slice(-12)}`, title: "Sala" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const itemIds: string[] = [];
    let changeOrderId: string | null = null;
    for (const [position, item] of items.entries()) {
      const rateId = await taxRate(transaction, item.taxBasisPoints ?? 2300);
      const { id: itemTypeId } = await transaction
        .insertInto("item_type")
        .values({ identifier: `type-${randomUUID()}`, tax_rate_id: rateId })
        .returning("id")
        .executeTakeFirstOrThrow();
      await transaction
        .insertInto(UNIT_TABLES[item.unit ?? "piece"])
        .values({ item_type_id: itemTypeId })
        .execute();
      await transaction.insertInto("item_type_withdrawal_excluded").values({ item_type_id: itemTypeId }).execute();
      const { id: itemId } = await transaction
        .insertInto("item")
        .values({
          job_id: jobId,
          item_type_id: itemTypeId,
          position,
          description: item.description,
          quantity: item.quantity,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      itemIds.push(itemId);
      if (item.unitAmount !== undefined)
        await transaction
          .insertInto("item_price")
          .values({ item_id: itemId, unit_amount: item.unitAmount, tax_rate_id: rateId })
          .execute();
      for (const discount of item.discounts ?? []) await addDiscount(transaction, discount, { item_id: itemId });
      if (item.canceled) await transaction.insertInto("item_canceled").values({ item_id: itemId }).execute();
      if (item.pendingChange) {
        changeOrderId ??= (
          await transaction
            .insertInto("change_order")
            .values({ job_id: jobId, number: 1 })
            .returning("id")
            .executeTakeFirstOrThrow()
        ).id;
        await transaction
          .insertInto("item_pending_change")
          .values({ item_id: itemId, change_order_id: changeOrderId })
          .execute();
      }
    }
    for (const discount of discounts) await addDiscount(transaction, discount, { job_id: jobId });
    if (canceled)
      await transaction.insertInto("job_canceled").values({ job_id: jobId, reason_text: "Desistiu" }).execute();
    return { jobId, clientPartyId, itemIds };
  });
}
