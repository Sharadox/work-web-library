import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { currentTime } from "@sharadox/work-web-library/work";
import { isTaskClosed, lockStaffMember, lockTask } from "@sharadox/work-web-library/time-entry";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * Starts a staff member's timer on a task, now, and returns the time entry's id. Finishing or canceling the task
 * stops it (migration `0002-time-stop`). Throws `WorkRefusal("staff-member-missing")`, `"task-missing"`,
 * `"task-closed"` (finished or canceled) or `"time-entry-running"` (the person has a timer running: stop it first).
 *
 * @example
 * const timeEntryId = await startTimeEntry(database, { taskId, staffMemberId }, options);
 */
export function startTimeEntry(
  database: Kysely<WorkDatabase>,
  { taskId, staffMemberId }: { taskId: string; staffMemberId: string },
  options: Pick<WorkOptions, "now">,
): Promise<string> {
  return inTransaction(database, async (transaction) => {
    await lockStaffMember(transaction, staffMemberId);
    await lockTask(transaction, taskId);
    if (await isTaskClosed(transaction, taskId)) throw new WorkRefusal("task-closed");
    const running = await transaction
      .selectFrom("time_entry_running")
      .select("time_entry_id")
      .where("staff_member_id", "=", staffMemberId)
      .executeTakeFirst();
    if (running) throw new WorkRefusal("time-entry-running", { timeEntryId: running.time_entry_id });
    const { id } = await transaction
      .insertInto("time_entry")
      .values({ task_id: taskId, staff_member_id: staffMemberId, created_at: currentTime(options) })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("time_entry_running")
      .values({ time_entry_id: id, staff_member_id: staffMemberId })
      .execute();
    return id;
  });
}
