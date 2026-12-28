import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { selectQuotationFacts } from "@sharadox/work-web-library/quotation-find";
import { readQuotationState } from "@sharadox/work-web-library/quotation-state";
import { currentDay } from "@sharadox/work-web-library/work";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * The hourly job: every sent quotation whose last day (`valid_until`, in the company's time zone) has passed gets
 * `quotation_expired`. Answers their ids, in the order they were made (none when nothing passed).
 *
 * @example
 * const expired = await expireQuotations(database, options); // plan their reminders' end
 */
export async function expireQuotations(
  database: Kysely<WorkDatabase>,
  options: Pick<WorkOptions, "now" | "timeZone">,
): Promise<string[]> {
  const today = currentDay(options);
  return inTransaction(database, async (transaction) => {
    const past = await transaction
      .selectFrom("quotation")
      .select("id")
      .select(selectQuotationFacts())
      .where("valid_until", "<", today)
      .where(({ exists, selectFrom }) =>
        exists(
          selectFrom("quotation_sent")
            .select("quotation_sent.id")
            .whereRef("quotation_sent.quotation_id", "=", "quotation.id"),
        ),
      )
      .orderBy("id")
      .forUpdate()
      .execute();
    const ids = past.filter((row) => readQuotationState(row) === "sent").map((row) => row.id);
    if (ids.length > 0)
      await transaction
        .insertInto("quotation_expired")
        .values(ids.map((quotation_id) => ({ quotation_id })))
        .execute();
    return ids;
  });
}
