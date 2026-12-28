import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { currentTime } from "@sharadox/work-web-library/work";
import { checkManualTime, lockStaffMember, lockTask } from "@sharadox/work-web-library/time-entry";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * Types in time worked afterwards (`minutes` from `startedAt`), on any task, finished ones included, and returns the
 * time entry's id. Throws `WorkRefusal("time-entry-start-invalid")`, `"time-entry-minutes-invalid"` (not whole, or
 * outside 1 to 1440), `"time-entry-future"` (it would end after now), `"staff-member-missing"` or `"task-missing"`.
 *
 * @example
 * await createManualTimeEntry(database, { taskId, staffMemberId, startedAt, minutes: 90 }, options);
 */
export async function createManualTimeEntry(
  database: Kysely<WorkDatabase>,
  {
    taskId,
    staffMemberId,
    startedAt,
    minutes,
  }: { taskId: string; staffMemberId: string; startedAt: Date; minutes: number },
  options: Pick<WorkOptions, "now">,
): Promise<string> {
  const now = currentTime(options);
  checkManualTime(startedAt, minutes, now);
  return inTransaction(database, async (transaction) => {
    await lockStaffMember(transaction, staffMemberId);
    await lockTask(transaction, taskId);
    const { id } = await transaction
      .insertInto("time_entry")
      .values({ task_id: taskId, staff_member_id: staffMemberId, created_at: now })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("time_entry_manual")
      .values({ time_entry_id: id, started_at: startedAt, minutes })
      .execute();
    return id;
  });
}
