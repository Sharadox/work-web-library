import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { createItemTasks } from "@sharadox/work-web-library/item-task-create";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { JobTaskCreateOptions } from "@sharadox/work-web-library/job-task-create/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Makes a job's tasks, in one transaction, and returns the new ones' ids: every active item's tasks (`createItemTasks`,
 * items neither canceled nor pending a change, in their order), then the job-level tasks from `job_task_template`
 * (the optional ones only when their key is in `optionalKeys`), each with its position, `task_job_template_origin`,
 * `task_after_items` when its template waits for the items, and the templates' dependencies between the tasks made.
 * A template already used for the job, and an item that has tasks, make nothing again, so it may be called again
 * (by a change order, or to add an optional task). Throws `WorkRefusal("job-missing")`.
 *
 * @example
 * const taskIds = await createJobTasks(transaction, jobId, { optionalKeys: ["installation"] });
 */
export async function createJobTasks(
  database: Kysely<WorkDatabase>,
  jobId: string,
  { optionalKeys = [] }: JobTaskCreateOptions = {},
): Promise<string[]> {
  return inTransaction(database, async (transaction) => {
    const job = await transaction.selectFrom("job").select("id").where("id", "=", jobId).forUpdate().executeTakeFirst();
    if (!job) throw new WorkRefusal("job-missing", { jobId });
    const items = await transaction
      .selectFrom("item")
      .select("id")
      .where("job_id", "=", jobId)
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
      .orderBy("position")
      .orderBy("id")
      .execute();
    const created: string[] = [];
    for (const item of items) created.push(...(await createItemTasks(transaction, item.id)));
    const templates = await transaction
      .selectFrom("job_task_template")
      .leftJoin("job_task_template_optional", "job_task_template_optional.job_task_template_id", "job_task_template.id")
      .leftJoin(
        "job_task_template_after_items",
        "job_task_template_after_items.job_task_template_id",
        "job_task_template.id",
      )
      .select([
        "job_task_template.id",
        "job_task_template.key",
        "job_task_template.task_type_id",
        "job_task_template.position",
        "job_task_template_optional.id as optional",
        "job_task_template_after_items.id as after_items",
      ])
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom("task_job_template_origin")
              .innerJoin("task_job", "task_job.task_id", "task_job_template_origin.task_id")
              .select("task_job_template_origin.id")
              .whereRef("task_job_template_origin.job_task_template_id", "=", "job_task_template.id")
              .where("task_job.job_id", "=", jobId),
          ),
        ),
      )
      .orderBy("job_task_template.position")
      .orderBy("job_task_template.key")
      .execute();
    const chosen = templates.filter((template) => template.optional === null || optionalKeys.includes(template.key));
    if (chosen.length === 0) return created;
    const tasks = await transaction
      .insertInto("task")
      .values(chosen.map(({ task_type_id, position }) => ({ task_type_id, position })))
      .returning("id")
      .execute();
    const taskOf = new Map(chosen.map((template, index) => [template.id, tasks[index]!.id]));
    await transaction
      .insertInto("task_job")
      .values(tasks.map(({ id }) => ({ task_id: id, job_id: jobId })))
      .execute();
    await transaction
      .insertInto("task_job_template_origin")
      .values(chosen.map((template) => ({ task_id: taskOf.get(template.id)!, job_task_template_id: template.id })))
      .execute();
    const afterItems = chosen.filter((template) => template.after_items !== null);
    if (afterItems.length > 0)
      await transaction
        .insertInto("task_after_items")
        .values(afterItems.map((template) => ({ task_id: taskOf.get(template.id)! })))
        .execute();
    const origins = await transaction
      .selectFrom("task_job_template_origin")
      .innerJoin("task_job", "task_job.task_id", "task_job_template_origin.task_id")
      .select(["task_job_template_origin.job_task_template_id", "task_job_template_origin.task_id"])
      .where("task_job.job_id", "=", jobId)
      .execute();
    const anyTaskOf = new Map(origins.map((origin) => [origin.job_task_template_id, origin.task_id]));
    const dependencies = await transaction
      .selectFrom("job_task_template_dependency")
      .select(["job_task_template_id", "required_job_task_template_id"])
      .execute();
    const rows = dependencies.flatMap((dependency) => {
      const taskId = anyTaskOf.get(dependency.job_task_template_id);
      const requiredTaskId = anyTaskOf.get(dependency.required_job_task_template_id);
      const isNew = taskOf.has(dependency.job_task_template_id) || taskOf.has(dependency.required_job_task_template_id);
      return isNew && taskId !== undefined && requiredTaskId !== undefined
        ? [{ task_id: taskId, required_task_id: requiredTaskId }]
        : [];
    });
    if (rows.length > 0) await transaction.insertInto("task_dependency").values(rows).execute();
    created.push(...tasks.map(({ id }) => id));
    return created;
  });
}
