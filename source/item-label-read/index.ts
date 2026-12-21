import type { Kysely } from "kysely";
import { readItems } from "@sharadox/work-web-library/item-select";
import type { Item } from "@sharadox/work-web-library/item-select/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * A label code as typed or scanned, in its stored form: upper case, without spaces or hyphens, with the letters
 * Crockford reads as digits (O as 0, I and L as 1); null when it can't be a code.
 *
 * @example
 * normalizeLabelCode("7k3q-d9xa"); // "7K3QD9XA"
 */
export function normalizeLabelCode(code: string): string | null {
  const normalized = code.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return /^[0-9A-HJKMNP-TV-Z]{8}$/.test(normalized) ? normalized : null;
}

/**
 * The item a label's code names (as typed or scanned, see `normalizeLabelCode`), or null.
 *
 * @example
 * const item = await readItemByLabel(database, "7K3Q-D9XA", "EUR");
 */
export async function readItemByLabel(
  database: Kysely<WorkDatabase>,
  code: string,
  currency: string,
): Promise<Item | null> {
  const normalized = normalizeLabelCode(code);
  if (normalized === null) return null;
  const [item] = await readItems(database, (query) => query.where("item_label.code", "=", normalized), currency);
  return item ?? null;
}
