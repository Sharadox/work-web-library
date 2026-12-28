import type { Kysely } from "kysely";
import { currentTime } from "@sharadox/work-web-library/work";
import { lockStaffMember } from "@sharadox/work-web-library/time-entry";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * Starts the timer of the person who starts (or resumes) a task, inside that transition's transaction: the staff
 * member linked to the Account gets a running time entry on the task from now, so the Time per Person and profit
 * reports count the work without a separate timer. A timer they had running on another task stops now (one runs per
 * person); one already running on this task stays. Does nothing for an Account no staff member is linked to (an
 * agent, a system job). Finishing or canceling the task stops it (migration `0002-time-stop`); holding it too.
 *
 * @example
 * await startTaskTimer(transaction, { taskId, accountId }, options);
 */
export async function startTaskTimer(
  transaction: Kysely<WorkDatabase>,
  { taskId, accountId }: { taskId: string; accountId: string },
  options: Pick<WorkOptions, "now">,
): Promise<void> {
  const linked = await transaction
    .selectFrom("staff_member_account")
    .select("staff_member_id")
    .where("account_id", "=", accountId)
    .executeTakeFirst();
  if (!linked) return;
  const staffMemberId = linked.staff_member_id;
  await lockStaffMember(transaction, staffMemberId);
  const now = currentTime(options);
  const running = await transaction
    .selectFrom("time_entry_running")
    .innerJoin("time_entry", "time_entry.id", "time_entry_running.time_entry_id")
    .select(["time_entry.id", "time_entry.task_id", "time_entry.created_at"])
    .where("time_entry_running.staff_member_id", "=", staffMemberId)
    .executeTakeFirst();
  if (running?.task_id === taskId) return;
  if (running) {
    const endedAt = new Date(Math.max(now.getTime(), new Date(running.created_at).getTime() + 1));
    await transaction.insertInto("time_entry_end").values({ time_entry_id: running.id, ended_at: endedAt }).execute();
  }
  const { id } = await transaction
    .insertInto("time_entry")
    .values({ task_id: taskId, staff_member_id: staffMemberId, created_at: now })
    .returning("id")
    .executeTakeFirstOrThrow();
  await transaction
    .insertInto("time_entry_running")
    .values({ time_entry_id: id, staff_member_id: staffMemberId })
    .execute();
}
