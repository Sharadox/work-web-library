import type { Kysely } from "kysely";
import { runTaskTransition } from "@sharadox/work-web-library/task-transition-run";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Resumes a task on hold (deletes its `task_hold`). Throws `WorkRefusal("task-not-on-hold")`, `task-finished`,
 * `task-canceled` or `task-missing`.
 *
 * @example
 * await resumeTask(database, { taskId }, options);
 */
export async function resumeTask(
  database: Kysely<WorkDatabase>,
  { taskId }: { taskId: string },
  options: TaskOptions,
): Promise<void> {
  await runTaskTransition(database, taskId, "resume", options, async (transaction) => {
    await transaction.deleteFrom("task_hold").where("task_id", "=", taskId).execute();
  });
}
