import { sql } from "kysely";
import type { Kysely } from "kysely";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Sets where a sequence of display numbers stands (`quotation` at 53, so the next is 54): for a company moving to the
 * platform with its own count. Refuses `sequence-invalid` for an identifier that isn't kebab-case or a negative value.
 *
 * @example
 * await setSequence(database, { identifier: "quotation", lastValue: 53 });
 */
export async function setSequence(
  database: Kysely<WorkDatabase>,
  { identifier, lastValue }: { identifier: string; lastValue: number },
): Promise<void> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(identifier) || !Number.isSafeInteger(lastValue) || lastValue < 0) {
    throw new WorkRefusal("sequence-invalid");
  }
  await database
    .insertInto("sequence")
    .values({ identifier, last_value: lastValue })
    .onConflict((conflict) => conflict.expression(sql`lower(identifier)`).doUpdateSet({ last_value: lastValue }))
    .execute();
}
