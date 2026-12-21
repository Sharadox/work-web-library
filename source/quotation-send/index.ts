import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { checkQuotationFacts } from "@sharadox/work-web-library/quotation-fact-check";
import { findQuotation, selectQuotationFacts } from "@sharadox/work-web-library/quotation-find";
import { checkQuotationJob } from "@sharadox/work-web-library/quotation-job-check";
import { checkQuotationTransition, readQuotationState } from "@sharadox/work-web-library/quotation-state";
import { currentDay } from "@sharadox/work-web-library/work";
import { translateDatabaseErrors } from "@sharadox/work-web-library/work-error-translate";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Marks a draft quotation sent (`quotation_sent`) and, in the same transaction, withdraws the job's open sent
 * quotation, which it replaces (answered as `withdrawnQuotationId`, null when there was none). Rendering, storing
 * and emailing the PDF are the application's. Refuses `quotation-missing`, `quotation-not-draft`, `job-canceled`,
 * `job-accepted`, `quotation-expired` (its last day already passed), and `quotation-open-exists` (another one sent at
 * the same moment).
 *
 * @example
 * const { withdrawnQuotationId } = await sendQuotation(database, quotationId, options);
 */
export async function sendQuotation(
  database: Kysely<WorkDatabase>,
  quotationId: string,
  options: Pick<WorkOptions, "now" | "timeZone">,
): Promise<{ withdrawnQuotationId: string | null }> {
  return translateDatabaseErrors(
    () =>
      inTransaction(database, async (transaction) => {
        const quotation = await findQuotation(transaction, quotationId, { lock: true });
        const refusal = checkQuotationTransition(quotation.state, "send");
        if (refusal) throw new WorkRefusal(refusal, { quotationId, state: quotation.state });
        await checkQuotationJob(transaction, quotation.jobId);
        if (quotation.validUntil < currentDay(options))
          throw new WorkRefusal("quotation-expired", { quotationId, validUntil: quotation.validUntil });
        const others = await transaction
          .selectFrom("quotation")
          .select("id")
          .select(selectQuotationFacts())
          .where("job_id", "=", quotation.jobId)
          .where("id", "<>", quotationId)
          .execute();
        const open = others.find((other) => readQuotationState(other) === "sent");
        if (open) await transaction.insertInto("quotation_withdrawn").values({ quotation_id: open.id }).execute();
        await transaction.insertInto("quotation_sent").values({ quotation_id: quotationId }).execute();
        await checkQuotationFacts(transaction);
        return { withdrawnQuotationId: open?.id ?? null };
      }),
    { "23514": "quotation-open-exists" },
  );
}
