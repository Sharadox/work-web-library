import type { Kysely } from "kysely";
import { deliverCompleteJob } from "@sharadox/work-web-library/job-complete-deliver";
import { runTaskTransition } from "@sharadox/work-web-library/task-transition-run";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Finishes a ready or started task (`task_finished`; from ready it writes `task_started` too) and, in the same
 * transaction, delivers its job when that made it complete (`deliverCompleteJob`), saying whether it did. Throws
 * `WorkRefusal` with `checkTaskTransition`'s identifier (`task-blocked`, `task-scheduled`, `task-on-hold`,
 * `task-finished`, `task-canceled`) or `task-missing`.
 *
 * @example
 * const { jobDelivered } = await finishTask(database, { taskId }, options);
 */
export async function finishTask(
  database: Kysely<WorkDatabase>,
  { taskId }: { taskId: string },
  options: TaskOptions,
): Promise<{ jobDelivered: boolean }> {
  return runTaskTransition(database, taskId, "finish", options, async (transaction, { state, jobId }) => {
    if (state === "ready") await transaction.insertInto("task_started").values({ task_id: taskId }).execute();
    await transaction.insertInto("task_finished").values({ task_id: taskId }).execute();
    return { jobDelivered: await deliverCompleteJob(transaction, jobId) };
  });
}
