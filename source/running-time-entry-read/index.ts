import type { Kysely } from "kysely";
import { currentTime } from "@sharadox/work-web-library/work";
import { selectTimeEntries, toTimeEntry } from "@sharadox/work-web-library/time-entry";
import type { TimeEntry } from "@sharadox/work-web-library/time-entry/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * A staff member's running time entry (for the timer bar: its task, its start and its minutes so far), or null.
 *
 * @example
 * const running = await readRunningTimeEntry(database, staffMemberId, options);
 */
export async function readRunningTimeEntry(
  database: Kysely<WorkDatabase>,
  staffMemberId: string,
  options: Pick<WorkOptions, "now">,
): Promise<TimeEntry | null> {
  const row = await selectTimeEntries(database)
    .where("time_entry_running.staff_member_id", "=", staffMemberId)
    .executeTakeFirst();
  return row ? toTimeEntry(row, currentTime(options)) : null;
}
