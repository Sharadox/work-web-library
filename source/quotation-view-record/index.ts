import type { Kysely } from "kysely";
import { findQuotation } from "@sharadox/work-web-library/quotation-find";
import { translateDatabaseErrors } from "@sharadox/work-web-library/work-error-translate";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Records that the client opened a quotation (`quotation_viewed`, one row each time), with a SHA-256 of their
 * address (lowercase hexadecimal, never the address itself). A draft was never shown to them. Refuses
 * `quotation-missing`, `quotation-not-sent` (a draft) and `ip-hash-invalid`.
 *
 * @example
 * await recordQuotationView(database, { quotationId, ipHash });
 */
export async function recordQuotationView(
  database: Kysely<WorkDatabase>,
  { quotationId, ipHash }: { quotationId: string; ipHash: string },
): Promise<void> {
  const quotation = await findQuotation(database, quotationId);
  if (quotation.state === "draft") throw new WorkRefusal("quotation-not-sent", { quotationId, state: quotation.state });
  await translateDatabaseErrors(
    () => database.insertInto("quotation_viewed").values({ quotation_id: quotationId, ip_hash: ipHash }).execute(),
    { "23514": "ip-hash-invalid" },
  );
}
