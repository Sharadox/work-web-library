import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { requireTask } from "@sharadox/work-web-library/task-require";
import { checkTaskDate } from "@sharadox/work-web-library/task-value-check";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Sets the day before which a task isn't ready (`task_start`, `yyyy-mm-dd`: it is scheduled until then), or removes
 * it with null. Throws `WorkRefusal("date-invalid")` or `task-missing`.
 *
 * @example
 * await setTaskStart(database, { taskId, startsOn: "2027-02-01" });
 */
export async function setTaskStart(
  database: Kysely<WorkDatabase>,
  { taskId, startsOn }: { taskId: string; startsOn: string | null },
): Promise<void> {
  const date = startsOn === null ? null : checkTaskDate(startsOn);
  await inTransaction(database, async (transaction) => {
    await requireTask(transaction, taskId, { lock: true });
    if (date === null) {
      await transaction.deleteFrom("task_start").where("task_id", "=", taskId).execute();
      return;
    }
    await transaction
      .insertInto("task_start")
      .values({ task_id: taskId, starts_on: date })
      .onConflict((conflict) => conflict.column("task_id").doUpdateSet({ starts_on: date }))
      .execute();
  });
}
