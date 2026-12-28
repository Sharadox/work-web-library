import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { addDays } from "@sharadox/time-web-library/day-add";
import { calculateJobTotals } from "@sharadox/work-web-library/job-total-calculate";
import { checkQuotationJob } from "@sharadox/work-web-library/quotation-job-check";
import { nextNumber } from "@sharadox/work-web-library/number-next";
import { currentDay, currentTime } from "@sharadox/work-web-library/work";
import { translateDatabaseErrors } from "@sharadox/work-web-library/work-error-translate";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { FrozenQuotation, QuotationFreezeInput } from "@sharadox/work-web-library/quotation-freeze/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** The longest validity, in days. */
const VALIDITY_MAXIMUM_DAYS = 3650;

/**
 * Freezes a job as it is now into a draft quotation (the job's next version, the next quotation number): every
 * active item's line (description, quantity, unit price and every amount, from `calculateJobTotals`), each line's own
 * discounts, the job's discounts, the amounts per tax rate, the totals and the terms. It is valid until today plus
 * `validityDays` in the company's time zone. Refuses `validity-invalid`, `job-missing`, `job-canceled`,
 * `job-accepted` (an accepted job changes through change orders), `item-unpriced`, `job-empty` (no active item),
 * `terms-missing`, and `quotation-number-taken` (the sequence set back below a number in use).
 *
 * @example
 * const { quotationId, number } = await freezeQuotation(database, { jobId, validityDays: 30, termsVersionId }, options);
 */
export async function freezeQuotation(
  database: Kysely<WorkDatabase>,
  { jobId, validityDays, termsVersionId }: QuotationFreezeInput,
  options: WorkOptions,
): Promise<FrozenQuotation> {
  if (!Number.isInteger(validityDays) || validityDays < 0 || validityDays > VALIDITY_MAXIMUM_DAYS)
    throw new WorkRefusal("validity-invalid", { validityDays });
  return inTransaction(database, async (transaction) => {
    const job = await transaction.selectFrom("job").select("id").where("id", "=", jobId).forUpdate().executeTakeFirst();
    if (!job) throw new WorkRefusal("job-missing", { jobId });
    await checkQuotationJob(transaction, jobId);
    const totals = await calculateJobTotals(transaction, jobId, options);
    if (totals.lines.length === 0) throw new WorkRefusal("job-empty", { jobId });
    if (termsVersionId !== undefined) {
      const terms = await transaction
        .selectFrom("terms_version")
        .select("id")
        .where("id", "=", termsVersionId)
        .executeTakeFirst();
      if (!terms) throw new WorkRefusal("terms-missing", { termsVersionId });
    }
    const { latest } = await transaction
      .selectFrom("quotation")
      .select(({ fn }) => fn.max("version").as("latest"))
      .where("job_id", "=", jobId)
      .executeTakeFirstOrThrow();
    const version = (latest ?? 0) + 1;
    const number = await nextNumber(transaction, "quotation", options.numbering.quotation, {
      timeZone: options.timeZone,
      now: currentTime(options),
    });
    const validUntil = addDays(currentDay(options), validityDays);
    const { id: quotationId } = await translateDatabaseErrors(
      () =>
        transaction
          .insertInto("quotation")
          .values({
            job_id: jobId,
            version,
            number,
            valid_until: validUntil,
            net_amount: totals.net.amount,
            tax_amount: totals.tax.amount,
            total_amount: totals.total.amount,
          })
          .returning("id")
          .executeTakeFirstOrThrow(),
      { "23505": "quotation-number-taken" },
    );
    await transaction
      .insertInto("quotation_tax")
      .values(
        totals.taxes.map((rate) => ({
          quotation_id: quotationId,
          basis_points: rate.basisPoints,
          net_amount: rate.net.amount,
          tax_amount: rate.tax.amount,
        })),
      )
      .execute();
    for (const [position, line] of totals.lines.entries()) {
      const { id: lineId } = await transaction
        .insertInto("quotation_line")
        .values({
          quotation_id: quotationId,
          position,
          item_id: line.itemId,
          description: line.description,
          quantity: line.quantity,
          unit_amount: line.unitAmount.amount,
          gross_amount: line.amount.amount,
          discount_amount: line.discount.amount,
          job_discount_amount: line.jobDiscount.amount,
          net_amount: line.net.amount,
          tax_rate_basis_points: line.taxBasisPoints,
          tax_amount: line.tax.amount,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      if (line.discounts.length > 0)
        await transaction
          .insertInto("quotation_line_discount")
          .values(
            line.discounts.map((discount, index) => ({
              quotation_line_id: lineId,
              position: index,
              description: discount.description,
              amount: discount.amount.amount,
            })),
          )
          .execute();
    }
    if (totals.discounts.length > 0)
      await transaction
        .insertInto("quotation_discount")
        .values(
          totals.discounts.map((discount, index) => ({
            quotation_id: quotationId,
            position: index,
            description: discount.description,
            amount: discount.amount.amount,
          })),
        )
        .execute();
    if (termsVersionId !== undefined)
      await transaction
        .insertInto("quotation_terms")
        .values({ quotation_id: quotationId, terms_version_id: termsVersionId })
        .execute();
    return { quotationId, version, number, validUntil };
  });
}
