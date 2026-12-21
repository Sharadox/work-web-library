import type { Kysely } from "kysely";
import { REASON_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { runTaskTransition } from "@sharadox/work-web-library/task-transition-run";
import { checkTaskText } from "@sharadox/work-web-library/task-value-check";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Reopens a finished task with a reason, in one transaction: deletes its `task_finished` (so it is open, and started,
 * again) and writes `task_reopened`. A job already delivered stays delivered. Throws `WorkRefusal("reason-invalid")`,
 * `task-not-finished`, `task-canceled` or `task-missing`.
 *
 * @example
 * await reopenTask(database, { taskId, reason: "The seam opened." }, options);
 */
export async function reopenTask(
  database: Kysely<WorkDatabase>,
  { taskId, reason }: { taskId: string; reason: string },
  options: TaskOptions,
): Promise<void> {
  const reasonText = checkTaskText(reason, REASON_MAXIMUM_LENGTH, "reason-invalid");
  await runTaskTransition(database, taskId, "reopen", options, async (transaction) => {
    await transaction.deleteFrom("task_finished").where("task_id", "=", taskId).execute();
    await transaction.insertInto("task_reopened").values({ task_id: taskId, reason_text: reasonText }).execute();
  });
}
