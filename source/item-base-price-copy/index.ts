import { sql, type Kysely } from "kysely";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** Items whose price follows their type's: no manual price, not canceled, on a job open to price changes. */
const FOLLOWING = sql`not exists (select 1 from item_price_manual where item_price_manual.item_id = item.id)
  and not exists (select 1 from item_canceled where item_canceled.item_id = item.id)
  and not exists (select 1 from job_canceled where job_canceled.job_id = item.job_id)
  and not exists (
    select 1 from quotation join quotation_sent on quotation_sent.quotation_id = quotation.id
    where quotation.job_id = item.job_id
      and not exists (select 1 from quotation_withdrawn where quotation_withdrawn.quotation_id = quotation.id)
      and not exists (select 1 from quotation_declined where quotation_declined.quotation_id = quotation.id)
      and not exists (select 1 from quotation_expired where quotation_expired.quotation_id = quotation.id))`;

/**
 * Copies an item type's base price and tax rate into `item_price`: for one item (`itemId`, whatever it is: making
 * it, or "Reset to Base Price", which also removes the price when the type has none), or for every item of a type
 * whose price follows it (`itemTypeId`: no `item_price_manual`, not canceled, on a job not canceled and without an
 * open or accepted quotation, so a sent quotation's prices never move).
 *
 * @example
 * await copyBasePrice(transaction, { itemTypeId });
 */
export async function copyBasePrice(
  database: Kysely<WorkDatabase>,
  target: { itemId: string } | { itemTypeId: string },
): Promise<void> {
  const which =
    "itemId" in target
      ? sql`item.id = ${target.itemId}`
      : sql`item.item_type_id = ${target.itemTypeId} and ${FOLLOWING}`;
  await sql`insert into item_price (item_id, unit_amount, tax_rate_id)
    select item.id, item_type_base_price.amount, item_type.tax_rate_id
    from item join item_type on item_type.id = item.item_type_id
    join item_type_base_price on item_type_base_price.item_type_id = item_type.id
    where ${which}
    on conflict (item_id) do update set unit_amount = excluded.unit_amount, tax_rate_id = excluded.tax_rate_id
    where item_price.unit_amount <> excluded.unit_amount or item_price.tax_rate_id <> excluded.tax_rate_id`.execute(
    database,
  );
  if ("itemId" in target) {
    await sql`delete from item_price where item_id = ${target.itemId} and not exists (
      select 1 from item join item_type_base_price on item_type_base_price.item_type_id = item.item_type_id
      where item.id = ${target.itemId})`.execute(database);
  }
}
