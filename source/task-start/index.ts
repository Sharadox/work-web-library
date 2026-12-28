import type { Kysely } from "kysely";
import { startTaskTimer } from "@sharadox/work-web-library/task-timer-start";
import { runTaskTransition } from "@sharadox/work-web-library/task-transition-run";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Starts a ready task (`task_started`) and, given the caller's `accountId`, their timer on it (`startTaskTimer`: a
 * running time entry for the staff member linked to that Account, so the time reports count the work). Throws `WorkRefusal` with `checkTaskTransition`'s identifier (`task-blocked`,
 * `task-scheduled`, `task-started`, `task-on-hold`, `task-finished`, `task-canceled`) or `task-missing`.
 *
 * @example
 * await startTask(database, { taskId, accountId }, options);
 */
export async function startTask(
  database: Kysely<WorkDatabase>,
  { taskId, accountId }: { taskId: string; accountId?: string | null },
  options: TaskOptions,
): Promise<void> {
  await runTaskTransition(database, taskId, "start", options, async (transaction) => {
    await transaction.insertInto("task_started").values({ task_id: taskId }).execute();
    if (accountId) await startTaskTimer(transaction, { taskId, accountId }, options);
  });
}
