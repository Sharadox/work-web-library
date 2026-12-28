import type { Kysely } from "kysely";
import { databaseErrorCode } from "@sharadox/database-web-library/database-error-code";
import { requireTask } from "@sharadox/work-web-library/task-require";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Makes a task depend on another of the same job (`task_dependency`: it is blocked until the required one is finished
 * or canceled); one already there changes nothing. Throws `WorkRefusal` with `task-missing` (either),
 * `dependency-loop` (the task itself, or one that already depends on it) or `dependency-other-job`.
 *
 * @example
 * await addTaskDependency(database, { taskId: upholsteryId, requiredTaskId: cuttingId });
 */
export async function addTaskDependency(
  database: Kysely<WorkDatabase>,
  { taskId, requiredTaskId }: { taskId: string; requiredTaskId: string },
): Promise<void> {
  try {
    await requireTask(database, taskId);
    await requireTask(database, requiredTaskId);
    await database
      .insertInto("task_dependency")
      .values({ task_id: taskId, required_task_id: requiredTaskId })
      .onConflict((conflict) => conflict.columns(["task_id", "required_task_id"]).doNothing())
      .execute();
  } catch (error) {
    if (databaseErrorCode(error) === "23514")
      throw new WorkRefusal((error as Error).message.includes("loop") ? "dependency-loop" : "dependency-other-job", {
        taskId,
        requiredTaskId,
      });
    throw error;
  }
}
