import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { copyBasePrice } from "@sharadox/work-web-library/item-base-price-copy";
import { lockJob } from "@sharadox/work-web-library/job-lock";
import { checkQuantity, checkText } from "@sharadox/work-web-library/value-check";
import { DESCRIPTION_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** The Crockford base-32 alphabet (no I, L, O, U). */
export const LABEL_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * A random label code: 8 Crockford base-32 characters (40 bits).
 *
 * @example
 * createLabelCode(); // "7K3QD9XA"
 */
export function createLabelCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => LABEL_ALPHABET[byte & 31]).join("");
}

/**
 * Creates an item in a job (after its others), of a type named by identifier, with a description and a quantity in
 * the type's unit, and returns its id and label code. Its price is the type's base price and tax rate, when it has
 * one; its label code is new (drawn again on a collision). Refuses `item-type-unknown`, `description-invalid` (empty
 * or over 2,000 characters), `quantity-invalid` (not above 0, over 999,999,999 or with more than 3 decimals),
 * `job-missing`, `job-canceled` and `job-closed`.
 *
 * @example
 * const { itemId, labelCode } = await createItem(database, { jobId, itemType: "curtain", description: "Living room, left window", quantity: 2.4 });
 */
export async function createItem(
  database: Kysely<WorkDatabase>,
  input: { jobId: string; itemType: string; description: string; quantity: number },
): Promise<{ itemId: string; labelCode: string }> {
  const description = checkText(input.description, DESCRIPTION_MAXIMUM_LENGTH, "description-invalid");
  const quantity = checkQuantity(input.quantity);
  return inTransaction(database, async (transaction) => {
    await lockJob(transaction, input.jobId);
    const itemType = await transaction
      .selectFrom("item_type")
      .select("id")
      .where((expression) => expression(expression.fn("lower", ["identifier"]), "=", input.itemType.toLowerCase()))
      .executeTakeFirst();
    if (!itemType) throw new WorkRefusal("item-type-unknown", { itemType: input.itemType });
    const { position } = await transaction
      .selectFrom("item")
      .select((expression) => expression.fn.coalesce(expression.fn.max("position"), expression.val(-1)).as("position"))
      .where("job_id", "=", input.jobId)
      .executeTakeFirstOrThrow();
    const { id: itemId } = await transaction
      .insertInto("item")
      .values({ job_id: input.jobId, item_type_id: itemType.id, position: Number(position) + 1, description, quantity })
      .returning("id")
      .executeTakeFirstOrThrow();
    await copyBasePrice(transaction, { itemId });
    for (;;) {
      const labelCode = createLabelCode();
      const made = await transaction
        .insertInto("item_label")
        .values({ item_id: itemId, code: labelCode })
        .onConflict((conflict) => conflict.column("code").doNothing())
        .returning("id")
        .executeTakeFirst();
      if (made) return { itemId, labelCode };
    }
  });
}
