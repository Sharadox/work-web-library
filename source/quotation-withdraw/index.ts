import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { checkQuotationFacts } from "@sharadox/work-web-library/quotation-fact-check";
import { findQuotation } from "@sharadox/work-web-library/quotation-find";
import { checkQuotationTransition } from "@sharadox/work-web-library/quotation-state";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Withdraws a draft or sent quotation (`quotation_withdrawn`): staff canceled it, or replace it with a new version.
 * Refuses `quotation-missing` and `quotation-not-open` (accepted, declined, expired or already withdrawn).
 *
 * @example
 * await withdrawQuotation(database, quotationId);
 */
export async function withdrawQuotation(database: Kysely<WorkDatabase>, quotationId: string): Promise<void> {
  await inTransaction(database, async (transaction) => {
    const quotation = await findQuotation(transaction, quotationId, { lock: true });
    const refusal = checkQuotationTransition(quotation.state, "withdraw");
    if (refusal) throw new WorkRefusal(refusal, { quotationId, state: quotation.state });
    await transaction.insertInto("quotation_withdrawn").values({ quotation_id: quotationId }).execute();
    await checkQuotationFacts(transaction);
  });
}
