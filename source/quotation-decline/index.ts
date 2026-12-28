import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { checkQuotationFacts } from "@sharadox/work-web-library/quotation-fact-check";
import { findQuotation } from "@sharadox/work-web-library/quotation-find";
import { checkQuotationTransition } from "@sharadox/work-web-library/quotation-state";
import { translateDatabaseErrors } from "@sharadox/work-web-library/work-error-translate";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Declines a sent quotation (`quotation_declined`), with the client's reason when they gave one (trimmed; a blank
 * one is none). Refuses `quotation-missing`, `quotation-not-sent` and `reason-invalid` (over 2000 characters).
 *
 * @example
 * await declineQuotation(database, { quotationId, reasonText: "Caro demais" });
 */
export async function declineQuotation(
  database: Kysely<WorkDatabase>,
  { quotationId, reasonText }: { quotationId: string; reasonText?: string },
): Promise<void> {
  const reason = reasonText?.trim() ?? "";
  await translateDatabaseErrors(
    () =>
      inTransaction(database, async (transaction) => {
        const quotation = await findQuotation(transaction, quotationId, { lock: true });
        const refusal = checkQuotationTransition(quotation.state, "decline");
        if (refusal) throw new WorkRefusal(refusal, { quotationId, state: quotation.state });
        const { id } = await transaction
          .insertInto("quotation_declined")
          .values({ quotation_id: quotationId })
          .returning("id")
          .executeTakeFirstOrThrow();
        if (reason)
          await transaction
            .insertInto("quotation_declined_reason")
            .values({ quotation_declined_id: id, reason_text: reason })
            .execute();
        await checkQuotationFacts(transaction);
      }),
    { "23514": "reason-invalid" },
  );
}
