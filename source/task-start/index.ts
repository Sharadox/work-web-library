import type { Kysely } from "kysely";
import { runTaskTransition } from "@sharadox/work-web-library/task-transition-run";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Starts a ready task (`task_started`). Throws `WorkRefusal` with `checkTaskTransition`'s identifier (`task-blocked`,
 * `task-scheduled`, `task-started`, `task-on-hold`, `task-finished`, `task-canceled`) or `task-missing`.
 *
 * @example
 * await startTask(database, { taskId }, options);
 */
export async function startTask(
  database: Kysely<WorkDatabase>,
  { taskId }: { taskId: string },
  options: TaskOptions,
): Promise<void> {
  await runTaskTransition(database, taskId, "start", options, async (transaction) => {
    await transaction.insertInto("task_started").values({ task_id: taskId }).execute();
  });
}
