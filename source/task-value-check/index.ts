import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";

/** The largest Postgres `integer`. */
const INTEGER_MAXIMUM = 2_147_483_647;

/**
 * A text a person typed (a note, a reason), trimmed; refused with `reason` when empty or over `maximum` characters.
 *
 * @example
 * checkTaskText("  Call before coming. ", 10_000, "note-invalid"); // "Call before coming."
 */
export function checkTaskText(value: string, maximum: number, reason: string): string {
  const text = value.trim();
  if (text.length === 0 || text.length > maximum) throw new WorkRefusal(reason);
  return text;
}

/**
 * A date written `yyyy-mm-dd` that exists in the calendar; refused as `date-invalid` otherwise.
 *
 * @example
 * checkTaskDate("2027-02-28"); // "2027-02-28"
 */
export function checkTaskDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  if (!valid) throw new WorkRefusal("date-invalid", { date: value });
  return value;
}

/**
 * A priority: a whole number a Postgres `integer` holds, negative ones included (higher comes first); refused as
 * `priority-invalid`.
 *
 * @example
 * checkTaskPriority(2); // 2
 */
export function checkTaskPriority(value: number): number {
  if (!Number.isInteger(value) || value > INTEGER_MAXIMUM || value < -INTEGER_MAXIMUM - 1)
    throw new WorkRefusal("priority-invalid", { value });
  return value;
}
