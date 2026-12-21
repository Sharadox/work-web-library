import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockDiscountTarget } from "@sharadox/work-web-library/discount-lock";
import { checkDiscountValue, writeDiscountValue } from "@sharadox/work-web-library/discount-value-write";
import { checkText } from "@sharadox/work-web-library/value-check";
import { TITLE_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { DiscountCreateInput } from "@sharadox/work-web-library/discount-create/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Creates a discount on an item or on a whole job, a percentage (basis points) or an amount, and returns its id.
 * How discounts apply is the totals' (item discounts in order, then job discounts split over the lines). Refuses
 * `discount-invalid` (not exactly one target and one value, or a value out of range), `description-invalid` (empty or
 * over 200 characters), `item-missing`, `job-missing`, `job-canceled`, `job-closed`, `item-canceled`,
 * `item-accepted` and `job-accepted`.
 *
 * @example
 * const discountId = await createDiscount(database, { jobId, description: "Returning Client", basisPoints: 500 });
 */
export async function createDiscount(database: Kysely<WorkDatabase>, input: DiscountCreateInput): Promise<string> {
  if ((input.itemId === undefined) === (input.jobId === undefined)) throw new WorkRefusal("discount-invalid");
  const description = checkText(input.description, TITLE_MAXIMUM_LENGTH, "description-invalid");
  const value = checkDiscountValue(input);
  return inTransaction(database, async (transaction) => {
    await lockDiscountTarget(
      transaction,
      input.itemId === undefined ? { jobId: input.jobId! } : { itemId: input.itemId },
    );
    const { id } = await transaction
      .insertInto("discount")
      .values({ description })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (input.itemId === undefined) {
      await transaction.insertInto("discount_job").values({ discount_id: id, job_id: input.jobId! }).execute();
    } else {
      await transaction.insertInto("discount_item").values({ discount_id: id, item_id: input.itemId }).execute();
    }
    await writeDiscountValue(transaction, id, value);
    return id;
  });
}
