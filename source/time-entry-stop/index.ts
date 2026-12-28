import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { currentTime } from "@sharadox/work-web-library/work";
import { lockStaffMember, readTimeEntry } from "@sharadox/work-web-library/time-entry";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { TimeEntry } from "@sharadox/work-web-library/time-entry/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * Stops a staff member's running timer now (just after its start, should the clock be behind it) and returns the
 * ended entry. Throws `WorkRefusal("staff-member-missing")` or `"time-entry-not-running"`.
 *
 * @example
 * const { minutes } = await stopTimeEntry(database, { staffMemberId }, options);
 */
export function stopTimeEntry(
  database: Kysely<WorkDatabase>,
  { staffMemberId }: { staffMemberId: string },
  options: Pick<WorkOptions, "now">,
): Promise<TimeEntry> {
  return inTransaction(database, async (transaction) => {
    await lockStaffMember(transaction, staffMemberId);
    const running = await transaction
      .selectFrom("time_entry_running")
      .innerJoin("time_entry", "time_entry.id", "time_entry_running.time_entry_id")
      .select(["time_entry.id", "time_entry.created_at"])
      .where("time_entry_running.staff_member_id", "=", staffMemberId)
      .executeTakeFirst();
    if (!running) throw new WorkRefusal("time-entry-not-running");
    const now = currentTime(options);
    const endedAt = new Date(Math.max(now.getTime(), new Date(running.created_at).getTime() + 1));
    await transaction.insertInto("time_entry_end").values({ time_entry_id: running.id, ended_at: endedAt }).execute();
    return (await readTimeEntry(transaction, running.id, now))!;
  });
}
