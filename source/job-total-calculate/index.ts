import type { Kysely } from "kysely";
import { applyDiscounts } from "@sharadox/money-web-library/discount-apply";
import { calculateTotals } from "@sharadox/money-web-library/total-calculate";
import { readDiscounts } from "@sharadox/work-web-library/discount-select";
import { readMoney } from "@sharadox/work-web-library/money-read";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { Discount } from "@sharadox/money-web-library/discount-apply/type";
import type { Discount as ListedDiscount } from "@sharadox/work-web-library/job-select/type";
import type { JobTotalDiscount, JobTotals } from "@sharadox/work-web-library/job-total-calculate/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * A job's lines and totals as a quotation would freeze them now, added up by money-web-library's `calculateTotals`
 * (prices with or without tax, and `taxRounding`, from the options): the active items (neither canceled nor waiting on
 * a change order) in position order, each with its price, its own discounts and its share of the job's discounts
 * (each kind's percentages, then fixed amounts, in the order they were made), its net, tax and total; the totals and
 * the amounts per rate. Refuses `job-missing`, and `item-unpriced` (detail `itemId`) for an active item without a
 * price.
 *
 * @example
 * const totals = await calculateJobTotals(database, jobId, options);
 * totals.total; // { amount: 75925, currency: "EUR" }
 */
export async function calculateJobTotals(
  database: Kysely<WorkDatabase>,
  jobId: string,
  options: Pick<WorkOptions, "currency" | "pricesIncludeTax" | "taxRounding">,
): Promise<JobTotals> {
  const { currency, pricesIncludeTax, taxRounding } = options;
  const money = (value: string | number) => readMoney(value, currency);
  const job = await database.selectFrom("job").select("id").where("id", "=", jobId).executeTakeFirst();
  if (!job) throw new WorkRefusal("job-missing", { jobId });
  const items = await database
    .selectFrom("item")
    .leftJoin("item_price", "item_price.item_id", "item.id")
    .leftJoin("tax_rate", "tax_rate.id", "item_price.tax_rate_id")
    .select([
      "item.id",
      "item.position",
      "item.description",
      "item.quantity",
      "item_price.unit_amount",
      "tax_rate.basis_points",
    ])
    .where("item.job_id", "=", jobId)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("item_canceled").select("item_canceled.id").whereRef("item_canceled.item_id", "=", "item.id"),
        ),
      ),
    )
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("item_pending_change")
            .select("item_pending_change.id")
            .whereRef("item_pending_change.item_id", "=", "item.id"),
        ),
      ),
    )
    .orderBy("item.position")
    .orderBy("item.id")
    .execute();
  const unpriced = items.find((item) => item.unit_amount === null);
  if (unpriced) throw new WorkRefusal("item-unpriced", { itemId: unpriced.id });
  const [byItem, byJob] = await Promise.all([
    readDiscounts(
      database,
      "item",
      items.map((item) => item.id),
      currency,
    ),
    readDiscounts(database, "job", [jobId], currency),
  ]);
  const toDiscount = (row: ListedDiscount): Discount =>
    row.basisPoints === null
      ? { type: "amount", amount: row.amount! }
      : { type: "percentage", basisPoints: row.basisPoints };
  const describe = (rows: ListedDiscount[], taken: { amount: number }[]): JobTotalDiscount[] =>
    rows.map((row, index) => ({
      discountId: row.id,
      description: row.description,
      basisPoints: row.basisPoints,
      amount: money(taken[index]!.amount),
    }));
  const itemDiscounts = items.map((item) => byItem.get(item.id) ?? []);
  const jobDiscounts = byJob.get(jobId) ?? [];
  const totals = calculateTotals({
    currency,
    pricesIncludeTax,
    taxRounding,
    lines: items.map((item, index) => ({
      quantity: String(item.quantity),
      unitAmount: money(item.unit_amount!),
      taxBasisPoints: item.basis_points!,
      discounts: itemDiscounts[index]!.map(toDiscount),
    })),
    discounts: jobDiscounts.map(toDiscount),
  });
  const subtotal = money(totals.amount.amount - totals.lineDiscount.amount);
  return {
    jobId,
    currency,
    pricesIncludeTax,
    lines: totals.lines.map((line, index) => {
      const item = items[index]!;
      const own = itemDiscounts[index]!;
      return {
        itemId: item.id,
        position: item.position,
        description: item.description,
        quantity: String(Number(item.quantity)),
        taxBasisPoints: item.basis_points!,
        unitAmount: money(item.unit_amount!),
        amount: line.amount,
        discounts: describe(own, applyDiscounts(line.amount, own.map(toDiscount)).discounts),
        discount: line.lineDiscount,
        jobDiscount: line.wholeDiscount,
        net: line.net,
        tax: line.tax,
        total: line.gross,
      };
    }),
    discounts: describe(jobDiscounts, applyDiscounts(subtotal, jobDiscounts.map(toDiscount)).discounts),
    amount: totals.amount,
    discount: totals.lineDiscount,
    jobDiscount: totals.wholeDiscount,
    net: totals.net,
    tax: totals.tax,
    total: totals.gross,
    taxes: totals.taxes.map(({ basisPoints, net, tax, gross }) => ({ basisPoints, net, tax, total: gross })),
  };
}
