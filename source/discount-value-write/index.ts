import type { Kysely } from "kysely";
import { checkAmount } from "@sharadox/work-web-library/value-check";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Checks a discount's value: exactly one of a percentage (whole basis points, 1–10,000) and an amount (whole minor
 * units above 0); refused as `discount-invalid`.
 *
 * @example
 * checkDiscountValue({ basisPoints: 1000 }); // { basisPoints: 1000 }
 */
export function checkDiscountValue({
  basisPoints,
  amount,
}: {
  basisPoints?: number;
  amount?: number;
}): { basisPoints: number } | { amount: number } {
  if ((basisPoints === undefined) === (amount === undefined)) throw new WorkRefusal("discount-invalid");
  if (amount !== undefined) return { amount: checkAmount(amount, "discount-invalid", 1) };
  if (!Number.isInteger(basisPoints) || basisPoints! < 1 || basisPoints! > 10_000) {
    throw new WorkRefusal("discount-invalid");
  }
  return { basisPoints: basisPoints! };
}

/**
 * Makes a discount's kind and value the one given (a percentage or an amount), replacing the other kind.
 *
 * @example
 * await writeDiscountValue(transaction, discountId, { amount: 500 });
 */
export async function writeDiscountValue(
  database: Kysely<WorkDatabase>,
  discountId: string,
  value: { basisPoints: number } | { amount: number },
): Promise<void> {
  if ("amount" in value) {
    await database.deleteFrom("discount_percentage").where("discount_id", "=", discountId).execute();
    await database
      .insertInto("discount_amount")
      .values({ discount_id: discountId, amount: value.amount })
      .onConflict((conflict) => conflict.column("discount_id").doUpdateSet({ amount: value.amount }))
      .execute();
  } else {
    await database.deleteFrom("discount_amount").where("discount_id", "=", discountId).execute();
    await database
      .insertInto("discount_percentage")
      .values({ discount_id: discountId, basis_points: value.basisPoints })
      .onConflict((conflict) => conflict.column("discount_id").doUpdateSet({ basis_points: value.basisPoints }))
      .execute();
  }
}
