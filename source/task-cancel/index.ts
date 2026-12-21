import type { Kysely } from "kysely";
import { deliverCompleteJob } from "@sharadox/work-web-library/job-complete-deliver";
import { runTaskTransition } from "@sharadox/work-web-library/task-transition-run";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Cancels an open task (`task_canceled`; a hold is deleted with it) and, in the same transaction, delivers its job when
 * the tasks left are all finished (`deliverCompleteJob`), saying whether it did. Throws `WorkRefusal("task-finished")`,
 * `task-canceled` or `task-missing`.
 *
 * @example
 * const { jobDelivered } = await cancelTask(database, { taskId }, options);
 */
export async function cancelTask(
  database: Kysely<WorkDatabase>,
  { taskId }: { taskId: string },
  options: TaskOptions,
): Promise<{ jobDelivered: boolean }> {
  return runTaskTransition(database, taskId, "cancel", options, async (transaction, { jobId }) => {
    await transaction.deleteFrom("task_hold").where("task_id", "=", taskId).execute();
    await transaction.insertInto("task_canceled").values({ task_id: taskId }).execute();
    return { jobDelivered: await deliverCompleteJob(transaction, jobId) };
  });
}
