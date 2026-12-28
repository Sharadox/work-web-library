import type { Kysely } from "kysely";
import { requireTask } from "@sharadox/work-web-library/task-require";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Takes a dependency off a task; one not there changes nothing. Throws `WorkRefusal("task-missing")`.
 *
 * @example
 * await removeTaskDependency(database, { taskId: sewingId, requiredTaskId: cuttingId });
 */
export async function removeTaskDependency(
  database: Kysely<WorkDatabase>,
  { taskId, requiredTaskId }: { taskId: string; requiredTaskId: string },
): Promise<void> {
  await requireTask(database, taskId);
  await database
    .deleteFrom("task_dependency")
    .where("task_id", "=", taskId)
    .where("required_task_id", "=", requiredTaskId)
    .execute();
}
