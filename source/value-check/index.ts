import { QUANTITY_MAXIMUM } from "@sharadox/work-web-library/work";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";

/** A kebab-case identifier or key, as every configuration row has. */
export const IDENTIFIER_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The largest Postgres `integer` (the smallest is one below its negative). */
const INTEGER_MAXIMUM = 2_147_483_647;

/**
 * A text a person typed, trimmed, refused with `reason` when empty or over `maximum` characters.
 *
 * @example
 * const title = checkText("  Living Room  ", 200, "title-invalid"); // "Living Room"
 */
export function checkText(value: string, maximum: number, reason: string): string {
  const text = value.trim();
  if (text.length === 0 || text.length > maximum) throw new WorkRefusal(reason);
  return text;
}

/**
 * A date written `yyyy-mm-dd` that exists in the calendar; refused as `date-invalid` otherwise.
 *
 * @example
 * checkDate("2027-02-28"); // "2027-02-28"
 */
export function checkDate(value: string): string {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : Number.NaN;
  const valid = !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
  if (!valid) throw new WorkRefusal("date-invalid", { date: value });
  return value;
}

/**
 * A priority: any whole number a Postgres `integer` holds (higher comes first); refused as `priority-invalid`.
 *
 * @example
 * checkPriority(10); // 10
 */
export function checkPriority(value: number): number {
  if (!Number.isInteger(value) || value > INTEGER_MAXIMUM || value < -INTEGER_MAXIMUM - 1)
    throw new WorkRefusal("priority-invalid", { value });
  return value;
}

/**
 * An amount in minor units: a safe whole number, at least `minimum` (0 unless told); refused with `reason`.
 *
 * @example
 * checkAmount(12_000, "price-invalid"); // 12000
 */
export function checkAmount(value: number, reason: string, minimum = 0): number {
  if (!Number.isSafeInteger(value) || value < minimum) throw new WorkRefusal(reason);
  return value;
}

/**
 * A quantity an item may have: above 0, at most 999,999,999, with at most 3 decimals; refused as `quantity-invalid`.
 *
 * @example
 * checkQuantity(2.4); // 2.4
 */
export function checkQuantity(quantity: number): number {
  const thousandths = quantity * 1000;
  if (!(quantity > 0) || quantity > QUANTITY_MAXIMUM || Math.abs(thousandths - Math.round(thousandths)) > 1e-6) {
    throw new WorkRefusal("quantity-invalid");
  }
  return quantity;
}
