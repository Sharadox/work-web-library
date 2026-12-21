import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { checkQuotationFacts } from "@sharadox/work-web-library/quotation-fact-check";
import { findQuotation } from "@sharadox/work-web-library/quotation-find";
import { checkQuotationJob } from "@sharadox/work-web-library/quotation-job-check";
import { checkQuotationTransition } from "@sharadox/work-web-library/quotation-state";
import { currentDay } from "@sharadox/work-web-library/work";
import { translateDatabaseErrors } from "@sharadox/work-web-library/work-error-translate";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** Whether a text is a real calendar date, `yyyy-mm-dd`. */
function isDate(text: string): boolean {
  const date = new Date(`${text}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

/**
 * Extends an expired quotation ("Extend", staff): deletes `quotation_expired` and moves `valid_until` to a day from
 * today on, so it is sent and open again. Refuses `quotation-missing`, `quotation-not-expired`,
 * `valid-until-invalid` (not a date, or before today in the company's time zone), `job-canceled`, `job-accepted`, and
 * `quotation-open-exists` (the job has another open quotation: a newer version was sent).
 *
 * @example
 * await extendQuotation(database, { quotationId, validUntil: "2027-02-15" }, options);
 */
export async function extendQuotation(
  database: Kysely<WorkDatabase>,
  { quotationId, validUntil }: { quotationId: string; validUntil: string },
  options: Pick<WorkOptions, "now" | "timeZone">,
): Promise<void> {
  await translateDatabaseErrors(
    () =>
      inTransaction(database, async (transaction) => {
        const quotation = await findQuotation(transaction, quotationId, { lock: true });
        const refusal = checkQuotationTransition(quotation.state, "extend");
        if (refusal) throw new WorkRefusal(refusal, { quotationId, state: quotation.state });
        if (!isDate(validUntil) || validUntil < currentDay(options))
          throw new WorkRefusal("valid-until-invalid", { validUntil });
        await checkQuotationJob(transaction, quotation.jobId);
        await transaction.deleteFrom("quotation_expired").where("quotation_id", "=", quotationId).execute();
        await transaction
          .updateTable("quotation")
          .set({ valid_until: validUntil })
          .where("id", "=", quotationId)
          .execute();
        await checkQuotationFacts(transaction);
      }),
    { "23514": "quotation-open-exists" },
  );
}
