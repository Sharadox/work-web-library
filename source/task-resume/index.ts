import type { Kysely } from "kysely";
import { startTaskTimer } from "@sharadox/work-web-library/task-timer-start";
import { runTaskTransition } from "@sharadox/work-web-library/task-transition-run";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Resumes a task on hold (deletes its `task_hold`) and, when it had been started and the caller's `accountId` is
 * given, starts their timer on it again (`startTaskTimer`). Throws `WorkRefusal("task-not-on-hold")`, `task-finished`,
 * `task-canceled` or `task-missing`.
 *
 * @example
 * await resumeTask(database, { taskId, accountId }, options);
 */
export async function resumeTask(
  database: Kysely<WorkDatabase>,
  { taskId, accountId }: { taskId: string; accountId?: string | null },
  options: TaskOptions,
): Promise<void> {
  await runTaskTransition(database, taskId, "resume", options, async (transaction) => {
    await transaction.deleteFrom("task_hold").where("task_id", "=", taskId).execute();
    if (!accountId) return;
    const started = await transaction
      .selectFrom("task_started")
      .select("task_id")
      .where("task_id", "=", taskId)
      .executeTakeFirst();
    if (started) await startTaskTimer(transaction, { taskId, accountId }, options);
  });
}
