import type { Kysely } from "kysely";
import { readItems } from "@sharadox/work-web-library/item-select";
import type { Item } from "@sharadox/work-web-library/item-select/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Every item of a job in its order (canceled ones too, marked), with their prices, labels and discounts.
 *
 * @example
 * const items = await listItems(database, jobId, "EUR");
 */
export function listItems(database: Kysely<WorkDatabase>, jobId: string, currency: string): Promise<Item[]> {
  return readItems(database, (query) => query.where("item.job_id", "=", jobId), currency);
}
