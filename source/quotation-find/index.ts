import { sql, type Kysely } from "kysely";
import { readQuotationState } from "@sharadox/work-web-library/quotation-state";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { FoundQuotation } from "@sharadox/work-web-library/quotation-find/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** Whether the quotation in the query (`quotation.id`) has a row in a fact table. */
const fact = (table: string) =>
  sql<boolean>`exists (select 1 from ${sql.table(table)} where ${sql.ref(`${table}.quotation_id`)} = quotation.id)`;

/**
 * The selections of a quotation's facts (`sent`, `accepted`, `declined`, `expired`, `withdrawn`), for a query from
 * `quotation`, to give `readQuotationState`.
 *
 * @example
 * const row = await database.selectFrom("quotation").select(selectQuotationFacts()).executeTakeFirst();
 */
export function selectQuotationFacts() {
  return [
    fact("quotation_sent").as("sent"),
    fact("quotation_accepted").as("accepted"),
    fact("quotation_declined").as("declined"),
    fact("quotation_expired").as("expired"),
    fact("quotation_withdrawn").as("withdrawn"),
  ];
}

/**
 * A quotation with its job, number, validity and state; with `lock`, its row is locked until the transaction ends, so
 * two transitions of one quotation run one after the other. Refuses `quotation-missing`.
 *
 * @example
 * const quotation = await findQuotation(transaction, quotationId, { lock: true });
 */
export async function findQuotation(
  database: Kysely<WorkDatabase>,
  quotationId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<FoundQuotation> {
  let query = database
    .selectFrom("quotation")
    .select(["id", "job_id", "version", "number", sql<string>`to_char(valid_until, 'YYYY-MM-DD')`.as("valid_until")])
    .select(selectQuotationFacts())
    .where("id", "=", quotationId);
  if (lock) query = query.forUpdate();
  const row = await query.executeTakeFirst();
  if (!row) throw new WorkRefusal("quotation-missing", { quotationId });
  return {
    id: row.id,
    jobId: row.job_id,
    version: row.version,
    number: row.number,
    validUntil: row.valid_until,
    state: readQuotationState(row),
  };
}
