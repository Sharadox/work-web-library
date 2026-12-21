import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { requireTask } from "@sharadox/work-web-library/task-require";
import { checkTaskDate } from "@sharadox/work-web-library/task-value-check";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Sets the day a task is due (`task_deadline`, `yyyy-mm-dd`: the feed's D is the earliest of it and what the job's
 * deadline leaves it), or removes it with null. Throws `WorkRefusal("date-invalid")` or `task-missing`.
 *
 * @example
 * await setTaskDeadline(database, { taskId, dueOn: "2027-02-01" });
 */
export async function setTaskDeadline(
  database: Kysely<WorkDatabase>,
  { taskId, dueOn }: { taskId: string; dueOn: string | null },
): Promise<void> {
  const date = dueOn === null ? null : checkTaskDate(dueOn);
  await inTransaction(database, async (transaction) => {
    await requireTask(transaction, taskId, { lock: true });
    if (date === null) {
      await transaction.deleteFrom("task_deadline").where("task_id", "=", taskId).execute();
      return;
    }
    await transaction
      .insertInto("task_deadline")
      .values({ task_id: taskId, due_on: date })
      .onConflict((conflict) => conflict.column("task_id").doUpdateSet({ due_on: date }))
      .execute();
  });
}
