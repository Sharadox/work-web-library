import { sql, type Kysely } from "kysely";
import { readTaskSummaries } from "@sharadox/work-web-library/task-summary-read";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { TaskSummary, TaskTarget } from "@sharadox/work-web-library/task/type";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Every task of a job (its items' tasks in the items' order, then the job's own) or of one item, each in its
 * position's order, as lists show them (`TaskSummary`). A job's tasks are few, so they come whole, not in pages.
 * Throws `WorkRefusal` with `task-target-invalid` (neither or both), `job-missing` or `item-missing`.
 *
 * @example
 * const tasks = await listTasks(database, { jobId }, options);
 */
export async function listTasks(
  database: Kysely<WorkDatabase>,
  { itemId, jobId }: TaskTarget,
  options: TaskOptions,
): Promise<TaskSummary[]> {
  if ((itemId === undefined) === (jobId === undefined)) throw new WorkRefusal("task-target-invalid");
  let rows: { id: string }[];
  if (itemId !== undefined) {
    const item = await database.selectFrom("item").select("id").where("id", "=", itemId).executeTakeFirst();
    if (!item) throw new WorkRefusal("item-missing", { itemId });
    rows = await database
      .selectFrom("task")
      .innerJoin("task_item", "task_item.task_id", "task.id")
      .select("task.id")
      .where("task_item.item_id", "=", itemId)
      .orderBy("task.position")
      .orderBy("task.id")
      .execute();
  } else {
    const job = await database.selectFrom("job").select("id").where("id", "=", jobId!).executeTakeFirst();
    if (!job) throw new WorkRefusal("job-missing", { jobId });
    ({ rows } = await sql<{ id: string }>`
      select task.id from task
      left join task_item on task_item.task_id = task.id
      left join item on item.id = task_item.item_id
      left join task_job on task_job.task_id = task.id
      where item.job_id = ${jobId} or task_job.job_id = ${jobId}
      order by item.position nulls last, item.id nulls last, task.position, task.id`.execute(database));
  }
  return readTaskSummaries(
    database,
    rows.map((row) => row.id),
    options,
  );
}
