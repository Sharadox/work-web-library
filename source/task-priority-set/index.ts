import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { requireTask } from "@sharadox/work-web-library/task-require";
import { checkTaskPriority } from "@sharadox/work-web-library/task-value-check";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Sets a task's own priority (`task_priority`, added to its job's in the feed: higher comes first, negative sinks), or
 * removes it with null (0). Throws `WorkRefusal("priority-invalid")` (not a whole number an `integer` holds) or
 * `task-missing`.
 *
 * @example
 * await setTaskPriority(database, { taskId, value: 2 });
 */
export async function setTaskPriority(
  database: Kysely<WorkDatabase>,
  { taskId, value }: { taskId: string; value: number | null },
): Promise<void> {
  const priority = value === null ? null : checkTaskPriority(value);
  await inTransaction(database, async (transaction) => {
    await requireTask(transaction, taskId, { lock: true });
    if (priority === null) {
      await transaction.deleteFrom("task_priority").where("task_id", "=", taskId).execute();
      return;
    }
    await transaction
      .insertInto("task_priority")
      .values({ task_id: taskId, value: priority })
      .onConflict((conflict) => conflict.column("task_id").doUpdateSet({ value: priority }))
      .execute();
  });
}
