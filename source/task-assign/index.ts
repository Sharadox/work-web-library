import type { Kysely } from "kysely";
import { databaseErrorCode } from "@sharadox/database-web-library/database-error-code";
import { requireTask } from "@sharadox/work-web-library/task-require";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Assigns an open task to an Account (`task_assignee`): from then on only its assignees have it in their feeds.
 * Assigning someone already assigned changes nothing. Throws `WorkRefusal` with `task-missing`, `task-closed`
 * (finished or canceled) or `account-missing`.
 *
 * @example
 * await assignTask(database, { taskId, accountId });
 */
export async function assignTask(
  database: Kysely<WorkDatabase>,
  { taskId, accountId }: { taskId: string; accountId: string },
): Promise<void> {
  await requireTask(database, taskId);
  const open = await database.selectFrom("task_open").select("id").where("task_id", "=", taskId).executeTakeFirst();
  if (!open) throw new WorkRefusal("task-closed", { taskId });
  try {
    await database
      .insertInto("task_assignee")
      .values({ task_id: taskId, account_id: accountId })
      .onConflict((conflict) => conflict.columns(["task_id", "account_id"]).doNothing())
      .execute();
  } catch (error) {
    if (databaseErrorCode(error) === "23503") throw new WorkRefusal("account-missing", { accountId });
    throw error;
  }
}
