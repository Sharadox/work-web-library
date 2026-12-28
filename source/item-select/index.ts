import { sql, type Kysely } from "kysely";
import { readDiscounts } from "@sharadox/work-web-library/discount-select";
import { readMoney } from "@sharadox/work-web-library/money-read";
import type { Item } from "@sharadox/work-web-library/item-select/type";
import type { ItemUnit } from "@sharadox/work-web-library/work-configuration-write/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** Whether an item's presence table has its row. */
const has = (table: string, column: string, outer: string) =>
  sql<boolean>`exists (select 1 from ${sql.table(table)} where ${sql.ref(`${table}.${column}`)} = ${sql.ref(outer)})`;

/**
 * Reads items as `Item`, in their job's order (position, then creation), with their discounts: those the `where`
 * callback keeps.
 *
 * @example
 * const items = await readItems(database, (query) => query.where("item.job_id", "=", jobId), "EUR");
 */
export async function readItems(
  database: Kysely<WorkDatabase>,
  where: (query: ReturnType<typeof selectItems>) => ReturnType<typeof selectItems>,
  currency: string,
): Promise<Item[]> {
  const rows = await where(selectItems(database)).execute();
  const discounts = await readDiscounts(
    database,
    "item",
    rows.map(({ id }) => id),
    currency,
  );
  return rows.map((row) => ({
    id: row.id,
    jobId: row.job_id,
    itemType: row.item_type,
    position: row.position,
    description: row.description,
    quantity: Number(row.quantity),
    unit: row.unit,
    unitPrice: row.unit_amount === null ? null : readMoney(row.unit_amount, currency),
    taxRate: row.tax_rate === null ? null : { identifier: row.tax_rate, basisPoints: row.basis_points! },
    priceManual: row.price_manual,
    canceled: row.canceled,
    pendingChange: row.pending_change,
    labelCode: row.code,
    discounts: discounts.get(row.id) ?? [],
  }));
}

/** The query `readItems` reads from. */
function selectItems(database: Kysely<WorkDatabase>) {
  return database
    .selectFrom("item")
    .innerJoin("item_type", "item_type.id", "item.item_type_id")
    .leftJoin("item_price", "item_price.item_id", "item.id")
    .leftJoin("tax_rate", "tax_rate.id", "item_price.tax_rate_id")
    .leftJoin("item_label", "item_label.item_id", "item.id")
    .select([
      "item.id",
      "item.job_id",
      "item_type.identifier as item_type",
      "item.position",
      "item.description",
      "item.quantity",
      "item_price.unit_amount",
      "tax_rate.identifier as tax_rate",
      "tax_rate.basis_points",
      "item_label.code",
    ])
    .select([
      sql<ItemUnit>`case when ${has("item_type_unit_piece", "item_type_id", "item_type.id")} then 'unit'
        when ${has("item_type_unit_meter", "item_type_id", "item_type.id")} then 'meter' else 'square-meter' end`.as(
        "unit",
      ),
      has("item_price_manual", "item_id", "item.id").as("price_manual"),
      has("item_canceled", "item_id", "item.id").as("canceled"),
      has("item_pending_change", "item_id", "item.id").as("pending_change"),
    ])
    .orderBy("item.position")
    .orderBy("item.id");
}
