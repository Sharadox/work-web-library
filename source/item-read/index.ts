import type { Kysely } from "kysely";
import { readItems } from "@sharadox/work-web-library/item-select";
import type { Item } from "@sharadox/work-web-library/item-select/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Reads an item with its price, label and discounts, or null when there is none.
 *
 * @example
 * const item = await readItem(database, itemId, "EUR");
 */
export async function readItem(database: Kysely<WorkDatabase>, itemId: string, currency: string): Promise<Item | null> {
  const [item] = await readItems(database, (query) => query.where("item.id", "=", itemId), currency);
  return item ?? null;
}
