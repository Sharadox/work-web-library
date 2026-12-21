import type { Kysely } from "kysely";
import { REASON_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { runTaskTransition } from "@sharadox/work-web-library/task-transition-run";
import { checkTaskText } from "@sharadox/work-web-library/task-value-check";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Puts a ready, started, scheduled or blocked task on hold with a reason (`task_hold`). Throws
 * `WorkRefusal("reason-invalid")` (empty, or over 2,000 characters), `checkTaskTransition`'s identifier
 * (`task-on-hold`, `task-finished`, `task-canceled`) or `task-missing`.
 *
 * @example
 * await holdTask(database, { taskId, reason: "The client is away until March." }, options);
 */
export async function holdTask(
  database: Kysely<WorkDatabase>,
  { taskId, reason }: { taskId: string; reason: string },
  options: TaskOptions,
): Promise<void> {
  const reasonText = checkTaskText(reason, REASON_MAXIMUM_LENGTH, "reason-invalid");
  await runTaskTransition(database, taskId, "hold", options, async (transaction) => {
    await transaction.insertInto("task_hold").values({ task_id: taskId, reason_text: reasonText }).execute();
  });
}
