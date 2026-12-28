import { sql, type Kysely } from "kysely";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Runs the quotation facts' checks (`quotation_state_check`, deferred to the commit) now, inside the transaction, then
 * defers them again: so a function changing facts gets the refusal itself (as a `23514`) even when it joins a
 * caller's transaction. Call it inside a transaction.
 *
 * @example
 * await inTransaction(database, async (transaction) => {
 *   await transaction.deleteFrom("quotation_expired").where("quotation_id", "=", id).execute();
 *   await checkQuotationFacts(transaction);
 * });
 */
export async function checkQuotationFacts(transaction: Kysely<WorkDatabase>): Promise<void> {
  await sql`set constraints quotation_state_check immediate`.execute(transaction);
  await sql`set constraints quotation_state_check deferred`.execute(transaction);
}
