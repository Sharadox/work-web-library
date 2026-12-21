import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { currentTime } from "@sharadox/work-web-library/work";
import { checkManualTime, selectTimeEntries, toTimeEntry } from "@sharadox/work-web-library/time-entry";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * Corrects a time entry: one typed in gets a new start, new minutes or both; a timed one that ended gets a new end;
 * a running one changes only by stopping. Anything left out stays. Throws `WorkRefusal("time-entry-missing")`,
 * `"time-entry-running"`, `"time-entry-manual"` (an end given to one typed in), `"time-entry-not-manual"` (a start or
 * minutes given to a timed one), `"time-entry-end-invalid"` (not after its start), `"time-entry-future"` (after now),
 * `"time-entry-start-invalid"` or `"time-entry-minutes-invalid"`.
 *
 * @example
 * await updateTimeEntry(database, { timeEntryId, minutes: 45 }, options);
 * await updateTimeEntry(database, { timeEntryId: timedId, endedAt: new Date("2027-01-04T17:00:00Z") }, options);
 */
export function updateTimeEntry(
  database: Kysely<WorkDatabase>,
  {
    timeEntryId,
    startedAt,
    minutes,
    endedAt,
  }: { timeEntryId: string; startedAt?: Date; minutes?: number; endedAt?: Date },
  options: Pick<WorkOptions, "now">,
): Promise<void> {
  return inTransaction(database, async (transaction) => {
    const row = await selectTimeEntries(transaction)
      .where("time_entry.id", "=", timeEntryId)
      .forUpdate("time_entry")
      .executeTakeFirst();
    if (!row) throw new WorkRefusal("time-entry-missing");
    const now = currentTime(options);
    const entry = toTimeEntry(row, now);
    if (entry.running) throw new WorkRefusal("time-entry-running");
    if (entry.manual) {
      if (endedAt) throw new WorkRefusal("time-entry-manual");
      const changed = { startedAt: startedAt ?? entry.startedAt, minutes: minutes ?? entry.minutes };
      checkManualTime(changed.startedAt, changed.minutes, now);
      await transaction
        .updateTable("time_entry_manual")
        .set({ started_at: changed.startedAt, minutes: changed.minutes })
        .where("time_entry_id", "=", timeEntryId)
        .execute();
      return;
    }
    if (startedAt || minutes !== undefined) throw new WorkRefusal("time-entry-not-manual");
    if (!endedAt) return;
    if (endedAt.getTime() <= entry.startedAt.getTime()) throw new WorkRefusal("time-entry-end-invalid");
    if (endedAt.getTime() > now.getTime()) throw new WorkRefusal("time-entry-future");
    await transaction
      .updateTable("time_entry_end")
      .set({ ended_at: endedAt })
      .where("time_entry_id", "=", timeEntryId)
      .execute();
  });
}
