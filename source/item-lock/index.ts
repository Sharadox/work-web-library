import { sql, type Kysely } from "kysely";
import { lockJob } from "@sharadox/work-web-library/job-lock";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Locks an item's job (see `lockJob`) for the rest of the transaction and checks the item may still change: it is
 * not canceled, and its job's quotation isn't accepted (after that, a change order changes it; an item a change order
 * adds may change until approved). Refuses `item-missing`, `job-canceled`, `job-closed`, `item-canceled` and
 * `item-accepted`. Answers the item's job and type.
 *
 * @example
 * const { jobId } = await lockItem(transaction, itemId);
 */
export async function lockItem(
  database: Kysely<WorkDatabase>,
  itemId: string,
): Promise<{ id: string; jobId: string; itemTypeId: string }> {
  const item = await database
    .selectFrom("item")
    .select(["id", "job_id", "item_type_id"])
    .select([
      sql<boolean>`exists (select 1 from item_canceled where item_canceled.item_id = item.id)`.as("canceled"),
      sql<boolean>`exists (select 1 from item_pending_change where item_pending_change.item_id = item.id)`.as(
        "pending_change",
      ),
    ])
    .where("id", "=", itemId)
    .executeTakeFirst();
  if (!item) throw new WorkRefusal("item-missing", { itemId });
  const job = await lockJob(database, item.job_id);
  if (item.canceled) throw new WorkRefusal("item-canceled", { itemId });
  if (job.accepted && !item.pending_change) throw new WorkRefusal("item-accepted", { itemId });
  return { id: item.id, jobId: item.job_id, itemTypeId: item.item_type_id };
}
