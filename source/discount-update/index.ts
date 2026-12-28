import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockDiscount } from "@sharadox/work-web-library/discount-lock";
import { checkDiscountValue, writeDiscountValue } from "@sharadox/work-web-library/discount-value-write";
import { checkText } from "@sharadox/work-web-library/value-check";
import { TITLE_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Changes a discount's description, or its value (a percentage or an amount, one of them, which may switch its
 * kind); anything left out stays. Refuses `discount-missing`, `discount-invalid`, `description-invalid` and what
 * changing its item or job refuses (`item-accepted`, `job-accepted`, `job-canceled`…).
 *
 * @example
 * await updateDiscount(database, { discountId, amount: 2_000 });
 */
export async function updateDiscount(
  database: Kysely<WorkDatabase>,
  input: { discountId: string; description?: string; basisPoints?: number; amount?: number },
): Promise<void> {
  const description =
    input.description === undefined
      ? undefined
      : checkText(input.description, TITLE_MAXIMUM_LENGTH, "description-invalid");
  const value = input.basisPoints === undefined && input.amount === undefined ? undefined : checkDiscountValue(input);
  return inTransaction(database, async (transaction) => {
    await lockDiscount(transaction, input.discountId);
    if (description !== undefined) {
      await transaction.updateTable("discount").set({ description }).where("id", "=", input.discountId).execute();
    }
    if (value !== undefined) await writeDiscountValue(transaction, input.discountId, value);
  });
}
