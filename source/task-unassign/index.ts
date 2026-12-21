import type { Kysely } from "kysely";
import { requireTask } from "@sharadox/work-web-library/task-require";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Takes an Account off a task's assignees; one not assigned changes nothing. A task left without assignees goes back
 * to everyone with one of its task type's Roles. Throws `WorkRefusal("task-missing")`.
 *
 * @example
 * await unassignTask(database, { taskId, accountId });
 */
export async function unassignTask(
  database: Kysely<WorkDatabase>,
  { taskId, accountId }: { taskId: string; accountId: string },
): Promise<void> {
  await requireTask(database, taskId);
  await database
    .deleteFrom("task_assignee")
    .where("task_id", "=", taskId)
    .where("account_id", "=", accountId)
    .execute();
}
