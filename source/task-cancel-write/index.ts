import type { Kysely } from "kysely";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Writes the cancellation of tasks, as canceling a task does: their holds are deleted and `task_canceled` written for
 * each still open (finished or canceled ones are left as they are). The caller has checked they may be canceled and
 * delivers the job after (`deliverCompleteJob`); `cancelTask` and `applyChangeOrder` both use it.
 *
 * @example
 * await writeTaskCancel(transaction, taskIds);
 */
export async function writeTaskCancel(database: Kysely<WorkDatabase>, taskIds: readonly string[]): Promise<void> {
  if (taskIds.length === 0) return;
  await database.deleteFrom("task_hold").where("task_id", "in", taskIds).execute();
  await database
    .insertInto("task_canceled")
    .columns(["task_id"])
    .expression((expression) =>
      expression.selectFrom("task_open").select("task_open.task_id").where("task_open.task_id", "in", taskIds),
    )
    .onConflict((conflict) => conflict.column("task_id").doNothing())
    .execute();
}
