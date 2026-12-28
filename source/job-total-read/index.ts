import type { Kysely } from "kysely";
import { calculateJobTotals } from "@sharadox/work-web-library/job-total-calculate";
import { isWorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { Money } from "@sharadox/money-web-library/money/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * A job's total now (`calculateJobTotals`), or null while one of its active items has no price (`item-unpriced`);
 * any other refusal is thrown.
 *
 * @example
 * const total = await readJobTotal(transaction, jobId, options); // { amount: 13000, currency: "EUR" } or null
 */
export async function readJobTotal(
  database: Kysely<WorkDatabase>,
  jobId: string,
  options: Pick<WorkOptions, "currency" | "pricesIncludeTax" | "taxRounding">,
): Promise<Money | null> {
  try {
    return (await calculateJobTotals(database, jobId, options)).total;
  } catch (error) {
    if (isWorkRefusal(error) && error.reason === "item-unpriced") return null;
    throw error;
  }
}
