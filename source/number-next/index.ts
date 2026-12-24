import { sql, type Kysely } from "kysely";
import { zonedParts } from "@sharadox/time-web-library/zoned-time";
import type { NumberFormat } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * A display number written in its format.
 *
 * @example
 * writeNumber({ prefix: "LPD-", yearly: true, digits: 4 }, 2027, 1); // "LPD-2027-0001"
 * writeNumber({ prefix: "", yearly: true, digits: 1, separator: "/" }, 2027, 1); // "2027/1"
 */
export function writeNumber(format: NumberFormat, year: number, value: number): string {
  const digits = String(value).padStart(format.digits, "0");
  return format.yearly ? `${format.prefix}${year}${format.separator ?? "-"}${digits}` : `${format.prefix}${digits}`;
}

/**
 * Takes the next display number of a kind (`job`, `quotation`, `payment-request`…): one counter per kind; its sequence is `<kind>-<year>` when the format is
 * yearly (the year in the company's time zone), else `<kind>`, counted in the `sequence` table so two at once never get
 * the same one. Run it inside the transaction that uses the number, so a rollback gives it back.
 *
 * @example
 * const number = await nextNumber(transaction, "quotation", format, { timeZone: "Europe/Lisbon", now: new Date() });
 */
export async function nextNumber(
  database: Kysely<WorkDatabase>,
  kind: string,
  format: NumberFormat,
  { timeZone, now }: { timeZone: string; now: Date },
): Promise<string> {
  const year = Number(zonedParts(now, timeZone).date.slice(0, 4));
  const identifier = format.yearly ? `${kind}-${year}` : kind;
  const { last_value } = await database
    .insertInto("sequence")
    .values({ identifier, last_value: 1 })
    .onConflict((conflict) =>
      conflict.expression(sql`lower(identifier)`).doUpdateSet({ last_value: sql`sequence.last_value + 1` }),
    )
    .returning("last_value")
    .executeTakeFirstOrThrow();
  return writeNumber(format, year, Number(last_value));
}
