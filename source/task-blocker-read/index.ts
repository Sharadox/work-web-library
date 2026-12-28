import { sql, type Kysely } from "kysely";
import type { Blocker } from "@sharadox/work-web-library/task-state/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * What blocks each task on the work side, by task id (every id given that exists, `[]` when nothing does):
 * `dependency` blockers for each required task neither finished nor canceled (a task after the items waits for every
 * open task of the job's active items, those neither canceled nor pending a change, in their order), then `approval`
 * blockers for each `approval_blocks_task` whose approval is neither approved nor withdrawn. Materials, payments and
 * appointments are other libraries' blockers: the platform gives them through `readOutsideBlockers`.
 *
 * @example
 * const blockers = await readTaskBlockers(database, [taskId]);
 * blockers.get(taskId); // [{ kind: "dependency", subjectId: cuttingId, expectedOn: null }]
 */
export async function readTaskBlockers(
  database: Kysely<WorkDatabase>,
  taskIds: readonly string[],
): Promise<Map<string, Blocker[]>> {
  const blockers = new Map<string, Blocker[]>();
  if (taskIds.length === 0) return blockers;
  /** One array parameter, however many tasks: `column = any($1)`. */
  const among = (column: string) => sql<boolean>`${sql.ref(column)} = any(${sql.val(taskIds)}::uuid[])`;
  const found = await database.selectFrom("task").select("id").where(among("task.id")).execute();
  const wanted = new Set(found.map(({ id }) => id));
  for (const id of taskIds) if (wanted.has(id)) blockers.set(id, []);
  const add = (taskId: string, blocker: Blocker) => blockers.get(taskId)!.push(blocker);
  const required = await database
    .selectFrom("task_dependency")
    .innerJoin("task_open", "task_open.task_id", "task_dependency.required_task_id")
    .innerJoin("task", "task.id", "task_dependency.required_task_id")
    .select(["task_dependency.task_id", "task_dependency.required_task_id"])
    .where(among("task_dependency.task_id"))
    .orderBy("task.position")
    .orderBy("task.id")
    .execute();
  for (const row of required)
    add(row.task_id, { kind: "dependency", subjectId: row.required_task_id, expectedOn: null });
  const itemTasks = await database
    .selectFrom("task_after_items")
    .innerJoin("task_job", "task_job.task_id", "task_after_items.task_id")
    .innerJoin("item", "item.job_id", "task_job.job_id")
    .innerJoin("task_item", "task_item.item_id", "item.id")
    .innerJoin("task_open", "task_open.task_id", "task_item.task_id")
    .innerJoin("task as item_task", "item_task.id", "task_item.task_id")
    .select(["task_after_items.task_id", "task_item.task_id as required_task_id"])
    .where(among("task_after_items.task_id"))
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("item_canceled")
            .select("item_canceled.id")
            .whereRef("item_canceled.item_id", "=", "item.id")
            .union(
              selectFrom("item_pending_change")
                .select("item_pending_change.id")
                .whereRef("item_pending_change.item_id", "=", "item.id"),
            ),
        ),
      ),
    )
    .orderBy("item.position")
    .orderBy("item.id")
    .orderBy("item_task.position")
    .orderBy("item_task.id")
    .execute();
  for (const row of itemTasks) {
    const known = blockers.get(row.task_id)!;
    if (!known.some((blocker) => blocker.subjectId === row.required_task_id))
      add(row.task_id, { kind: "dependency", subjectId: row.required_task_id, expectedOn: null });
  }
  const approvals = await database
    .selectFrom("approval_blocks_task")
    .select(["approval_blocks_task.task_id", "approval_blocks_task.approval_id"])
    .where(among("approval_blocks_task.task_id"))
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("approval_approved")
            .select("approval_approved.id")
            .whereRef("approval_approved.approval_id", "=", "approval_blocks_task.approval_id")
            .union(
              selectFrom("approval_withdrawn")
                .select("approval_withdrawn.id")
                .whereRef("approval_withdrawn.approval_id", "=", "approval_blocks_task.approval_id"),
            ),
        ),
      ),
    )
    .orderBy("approval_blocks_task.approval_id")
    .execute();
  for (const row of approvals) add(row.task_id, { kind: "approval", subjectId: row.approval_id, expectedOn: null });
  return blockers;
}
