import { sql, type Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { NOTE_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { checkTaskText } from "@sharadox/work-web-library/task-value-check";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { TaskCreateInput } from "@sharadox/work-web-library/task-create/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Adds a task by hand to an item or to the job (exactly one of `itemId` and `jobId`), of a task type, at a position
 * (after the last of its item's or job's tasks when absent), with an optional first note, in one transaction, and
 * returns its id. Throws `WorkRefusal` with `task-target-invalid` (neither or both), `item-missing`, `job-missing`,
 * `item-canceled`, `job-canceled`, `task-type-missing`, `position-invalid` (not a whole number from 0) or
 * `note-invalid`.
 *
 * @example
 * const taskId = await createTask(database, { itemId, taskTypeId: sewingId, note: "Double seam." });
 */
export async function createTask(database: Kysely<WorkDatabase>, input: TaskCreateInput): Promise<string> {
  const { itemId, jobId, taskTypeId, position, note } = input;
  if ((itemId === undefined) === (jobId === undefined)) throw new WorkRefusal("task-target-invalid");
  if (position !== undefined && (!Number.isInteger(position) || position < 0 || position > 2_147_483_647))
    throw new WorkRefusal("position-invalid", { position });
  const noteText = note === undefined ? undefined : checkTaskText(note, NOTE_MAXIMUM_LENGTH, "note-invalid");
  return inTransaction(database, async (transaction) => {
    let targetJobId: string;
    if (itemId !== undefined) {
      const item = await transaction
        .selectFrom("item")
        .select(({ exists, selectFrom }) => [
          "job_id",
          exists(selectFrom("item_canceled").select("id").whereRef("item_canceled.item_id", "=", "item.id")).as(
            "canceled",
          ),
        ])
        .where("id", "=", itemId)
        .forUpdate()
        .executeTakeFirst();
      if (!item) throw new WorkRefusal("item-missing", { itemId });
      if (item.canceled) throw new WorkRefusal("item-canceled", { itemId });
      targetJobId = item.job_id;
    } else {
      targetJobId = jobId!;
    }
    const job = await transaction
      .selectFrom("job")
      .select(({ exists, selectFrom }) =>
        exists(selectFrom("job_canceled").select("id").whereRef("job_canceled.job_id", "=", "job.id")).as("canceled"),
      )
      .where("id", "=", targetJobId)
      .forUpdate()
      .executeTakeFirst();
    if (!job) throw new WorkRefusal("job-missing", { jobId: targetJobId });
    if (job.canceled) throw new WorkRefusal("job-canceled", { jobId: targetJobId });
    const type = await transaction.selectFrom("task_type").select("id").where("id", "=", taskTypeId).executeTakeFirst();
    if (!type) throw new WorkRefusal("task-type-missing", { taskTypeId });
    const siblings =
      itemId !== undefined
        ? sql<number | null>`(select max(task.position) from task join task_item on task_item.task_id = task.id
            where task_item.item_id = ${itemId})`
        : sql<number | null>`(select max(task.position) from task join task_job on task_job.task_id = task.id
            where task_job.job_id = ${targetJobId})`;
    const { rows } = await sql<{ last: number | null }>`select ${siblings} as last`.execute(transaction);
    const last = rows[0]!.last;
    const { id } = await transaction
      .insertInto("task")
      .values({ task_type_id: taskTypeId, position: position ?? (last === null ? 0 : last + 1) })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (itemId !== undefined)
      await transaction.insertInto("task_item").values({ task_id: id, item_id: itemId }).execute();
    else await transaction.insertInto("task_job").values({ task_id: id, job_id: targetJobId }).execute();
    if (noteText !== undefined)
      await transaction.insertInto("task_note").values({ task_id: id, text: noteText }).execute();
    return id;
  });
}
