import { sql, type Kysely } from "kysely";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * A task's job id, refusing a task that isn't there with `WorkRefusal("task-missing")`; with `lock`, the task's row is
 * locked until the transaction ends.
 *
 * @example
 * const { jobId } = await requireTask(transaction, taskId, { lock: true });
 */
export async function requireTask(
  database: Kysely<WorkDatabase>,
  taskId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<{ jobId: string }> {
  const query = database
    .selectFrom("task")
    .select(sql<string>`task_job_id(task.id)`.as("job_id"))
    .where("id", "=", taskId);
  const task = await (lock ? query.forUpdate() : query).executeTakeFirst();
  if (!task) throw new WorkRefusal("task-missing", { taskId });
  return { jobId: task.job_id };
}
