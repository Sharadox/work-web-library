import { sql, type Kysely } from "kysely";
import { readTaskStates } from "@sharadox/work-web-library/task-state-read";
import type { TaskSummary } from "@sharadox/work-web-library/task/type";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * The tasks given as lists show them (`TaskSummary`: state, blockers, dates, priority, assignees, dependencies), in
 * the order given, those that aren't there left out.
 *
 * @example
 * const [task] = await readTaskSummaries(database, [taskId], options);
 */
export async function readTaskSummaries(
  database: Kysely<WorkDatabase>,
  taskIds: readonly string[],
  options: TaskOptions,
): Promise<TaskSummary[]> {
  const rows = await database
    .selectFrom("task")
    .leftJoin("task_item", "task_item.task_id", "task.id")
    .leftJoin("task_start", "task_start.task_id", "task.id")
    .leftJoin("task_deadline", "task_deadline.task_id", "task.id")
    .leftJoin("task_priority", "task_priority.task_id", "task.id")
    .leftJoin("task_after_items", "task_after_items.task_id", "task.id")
    .select([
      "task.id",
      sql<string>`task_job_id(task.id)`.as("job_id"),
      "task_item.item_id",
      "task.task_type_id",
      "task.position",
      "task.created_at",
      "task_after_items.id as after_items",
      sql<string | null>`to_char(task_start.starts_on, 'YYYY-MM-DD')`.as("starts_on"),
      sql<string | null>`to_char(task_deadline.due_on, 'YYYY-MM-DD')`.as("due_on"),
      "task_priority.value as priority",
    ])
    .where(sql<boolean>`task.id = any(${sql.val(taskIds)}::uuid[])`)
    .execute();
  if (rows.length === 0) return [];
  const found = rows.map((row) => row.id);
  const statuses = await readTaskStates(database, found, options);
  const assignees = await database
    .selectFrom("task_assignee")
    .select(["task_id", "account_id"])
    .where("task_id", "in", found)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  const dependencies = await database
    .selectFrom("task_dependency")
    .select(["task_id", "required_task_id"])
    .where("task_id", "in", found)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  const group = (pairs: readonly { task_id: string }[], value: (pair: never) => string) => {
    const grouped = new Map<string, string[]>();
    for (const pair of pairs) grouped.set(pair.task_id, [...(grouped.get(pair.task_id) ?? []), value(pair as never)]);
    return grouped;
  };
  const assigneesOf = group(assignees, (pair: { account_id: string }) => pair.account_id);
  const requiredOf = group(dependencies, (pair: { required_task_id: string }) => pair.required_task_id);
  const byId = new Map(
    rows.map((row) => {
      const status = statuses.get(row.id)!;
      const summary: TaskSummary = {
        id: row.id,
        jobId: row.job_id,
        itemId: row.item_id,
        taskTypeId: row.task_type_id,
        position: row.position,
        afterItems: row.after_items !== null,
        state: status.state,
        blockers: status.blockers,
        availableOn: status.availableOn,
        startOn: row.starts_on,
        deadline: row.due_on,
        priority: row.priority,
        assigneeIds: assigneesOf.get(row.id) ?? [],
        requiredTaskIds: requiredOf.get(row.id) ?? [],
        createdAt: row.created_at,
      };
      return [row.id, summary];
    }),
  );
  return taskIds.flatMap((id) => byId.get(id) ?? []);
}
