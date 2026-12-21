import { sql, type Kysely } from "kysely";
import { readPage } from "@sharadox/interface-web-library/page";
import { readMoney } from "@sharadox/work-web-library/money-read";
import { selectQuotationFacts } from "@sharadox/work-web-library/quotation-find";
import { readQuotationState } from "@sharadox/work-web-library/quotation-state";
import type { Page } from "@sharadox/interface-web-library/page/type";
import type { QuotationListInput, QuotationSummary } from "@sharadox/work-web-library/quotation-list/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * A page of quotations, newest first (`readPage`, up to 100 at a time): one job's, every quotation of one client
 * party's jobs, or every one. Throws `PageInputError` for a wrong `limit` or `cursor`.
 *
 * @example
 * const page = await listQuotations(database, { clientPartyId }, options);
 * const next = await listQuotations(database, { clientPartyId, cursor: page.nextCursor }, options);
 */
export async function listQuotations(
  database: Kysely<WorkDatabase>,
  { jobId, clientPartyId, cursor, limit }: QuotationListInput,
  options: Pick<WorkOptions, "currency">,
): Promise<Page<QuotationSummary>> {
  let query = database
    .selectFrom("quotation")
    .innerJoin("job", "job.id", "quotation.job_id")
    .select([
      "quotation.id",
      "quotation.job_id",
      "job.client_party_id",
      "quotation.version",
      "quotation.number",
      sql<string>`to_char(quotation.valid_until, 'YYYY-MM-DD')`.as("valid_until"),
      "quotation.total_amount",
      "quotation.created_at",
    ])
    .select(selectQuotationFacts());
  if (jobId !== undefined) query = query.where("quotation.job_id", "=", jobId);
  if (clientPartyId !== undefined) query = query.where("job.client_party_id", "=", clientPartyId);
  const page = await readPage(
    query,
    [
      { expression: sql`quotation.created_at`, direction: "desc", type: "timestamp" },
      { expression: sql`quotation.id`, direction: "desc", type: "uuid" },
    ],
    { cursor, limit },
  );
  return {
    items: page.items.map((row) => ({
      id: row.id,
      jobId: row.job_id,
      clientPartyId: row.client_party_id,
      version: row.version,
      number: row.number,
      validUntil: row.valid_until,
      state: readQuotationState(row),
      total: readMoney(row.total_amount, options.currency),
      createdAt: row.created_at,
    })),
    nextCursor: page.nextCursor,
  };
}
