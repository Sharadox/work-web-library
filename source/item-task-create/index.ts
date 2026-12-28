import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Makes an item's tasks from its item type's task templates (each with its template's task type and position, its
 * `task_template_origin`, and the templates' dependencies between them), in one transaction, and returns their ids in
 * the templates' order. Makes nothing (and returns `[]`) when the item already has tasks. Called when a quotation is
 * accepted and when a change order adds an item. Throws `WorkRefusal("item-missing")`.
 *
 * @example
 * const taskIds = await createItemTasks(transaction, itemId);
 */
export async function createItemTasks(database: Kysely<WorkDatabase>, itemId: string): Promise<string[]> {
  return inTransaction(database, async (transaction) => {
    const item = await transaction
      .selectFrom("item")
      .select("item_type_id")
      .where("id", "=", itemId)
      .forUpdate()
      .executeTakeFirst();
    if (!item) throw new WorkRefusal("item-missing", { itemId });
    const existing = await transaction
      .selectFrom("task_item")
      .select("id")
      .where("item_id", "=", itemId)
      .limit(1)
      .executeTakeFirst();
    if (existing) return [];
    const templates = await transaction
      .selectFrom("task_template")
      .select(["id", "task_type_id", "position"])
      .where("item_type_id", "=", item.item_type_id)
      .orderBy("position")
      .orderBy("key")
      .execute();
    if (templates.length === 0) return [];
    const tasks = await transaction
      .insertInto("task")
      .values(templates.map(({ task_type_id, position }) => ({ task_type_id, position })))
      .returning("id")
      .execute();
    const taskOf = new Map(templates.map((template, index) => [template.id, tasks[index]!.id]));
    await transaction
      .insertInto("task_item")
      .values(tasks.map(({ id }) => ({ task_id: id, item_id: itemId })))
      .execute();
    await transaction
      .insertInto("task_template_origin")
      .values(templates.map((template) => ({ task_id: taskOf.get(template.id)!, task_template_id: template.id })))
      .execute();
    const dependencies = await transaction
      .selectFrom("task_template_dependency")
      .select(["task_template_id", "required_task_template_id"])
      .where("item_type_id", "=", item.item_type_id)
      .execute();
    if (dependencies.length > 0)
      await transaction
        .insertInto("task_dependency")
        .values(
          dependencies.map((dependency) => ({
            task_id: taskOf.get(dependency.task_template_id)!,
            required_task_id: taskOf.get(dependency.required_task_template_id)!,
          })),
        )
        .execute();
    return tasks.map(({ id }) => id);
  });
}
