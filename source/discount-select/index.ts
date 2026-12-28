import type { Kysely } from "kysely";
import { readMoney } from "@sharadox/work-web-library/money-read";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { Discount } from "@sharadox/work-web-library/job-select/type";

/**
 * The discounts of some items (`item`) or jobs (`job`), oldest first, by the item's or the job's id (absent: none).
 *
 * @example
 * const discounts = await readDiscounts(database, "item", itemIds, "EUR");
 * discounts.get(itemId) ?? [];
 */
export async function readDiscounts(
  database: Kysely<WorkDatabase>,
  target: "item" | "job",
  ids: readonly string[],
  currency: string,
): Promise<Map<string, Discount[]>> {
  const discounts = new Map<string, Discount[]>();
  if (ids.length === 0) return discounts;
  const base = database
    .selectFrom("discount")
    .leftJoin("discount_percentage", "discount_percentage.discount_id", "discount.id")
    .leftJoin("discount_amount", "discount_amount.discount_id", "discount.id")
    .select(["discount.id", "discount.description", "discount_percentage.basis_points", "discount_amount.amount"])
    .orderBy("discount.id");
  const rows =
    target === "item"
      ? await base
          .innerJoin("discount_item", "discount_item.discount_id", "discount.id")
          .select("discount_item.item_id as owner_id")
          .where("discount_item.item_id", "in", ids)
          .execute()
      : await base
          .innerJoin("discount_job", "discount_job.discount_id", "discount.id")
          .select("discount_job.job_id as owner_id")
          .where("discount_job.job_id", "in", ids)
          .execute();
  for (const row of rows) {
    const discount: Discount = {
      id: row.id,
      description: row.description,
      basisPoints: row.basis_points,
      amount: row.amount === null ? null : readMoney(row.amount, currency),
    };
    discounts.set(row.owner_id, [...(discounts.get(row.owner_id) ?? []), discount]);
  }
  return discounts;
}
