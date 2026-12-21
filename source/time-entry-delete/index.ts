import type { Kysely } from "kysely";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Deletes a time entry (a running one stops counting with it). Throws `WorkRefusal("time-entry-missing")`.
 *
 * @example
 * await deleteTimeEntry(database, timeEntryId);
 */
export async function deleteTimeEntry(database: Kysely<WorkDatabase>, timeEntryId: string): Promise<void> {
  const result = await database.deleteFrom("time_entry").where("id", "=", timeEntryId).executeTakeFirst();
  if (result.numDeletedRows === 0n) throw new WorkRefusal("time-entry-missing");
}
