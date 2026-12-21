import { sql, type Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockItem } from "@sharadox/work-web-library/item-lock";
import { checkAmount } from "@sharadox/work-web-library/value-check";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Sets an item's unit price by hand (minor units, with or without tax as the company types prices), marking it
 * manual (`item_price_manual`) so base price changes leave it; its tax rate stays, or is its type's when it had no
 * price. Refuses `price-invalid`, `item-missing`, `job-canceled`, `job-closed`, `item-canceled` and `item-accepted`.
 *
 * @example
 * await setItemPrice(database, { itemId, unitAmount: 9_500 });
 */
export async function setItemPrice(
  database: Kysely<WorkDatabase>,
  { itemId, unitAmount }: { itemId: string; unitAmount: number },
): Promise<void> {
  const amount = checkAmount(unitAmount, "price-invalid");
  return inTransaction(database, async (transaction) => {
    await lockItem(transaction, itemId);
    await sql`insert into item_price (item_id, unit_amount, tax_rate_id)
      select item.id, ${amount}, item_type.tax_rate_id from item join item_type on item_type.id = item.item_type_id
      where item.id = ${itemId}
      on conflict (item_id) do update set unit_amount = excluded.unit_amount`.execute(transaction);
    await transaction
      .insertInto("item_price_manual")
      .values({ item_id: itemId })
      .onConflict((conflict) => conflict.column("item_id").doNothing())
      .execute();
  });
}
