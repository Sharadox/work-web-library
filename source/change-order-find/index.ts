import type { Kysely } from "kysely";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * A change order's job, number and approval. Refuses `change-order-missing`.
 *
 * @example
 * const { approvalId } = await findChangeOrder(database, changeOrderId);
 */
export async function findChangeOrder(
  database: Kysely<WorkDatabase>,
  changeOrderId: string,
): Promise<{ id: string; jobId: string; number: number; approvalId: string }> {
  const row = await database
    .selectFrom("change_order")
    .innerJoin("change_order_approval", "change_order_approval.change_order_id", "change_order.id")
    .select(["change_order.id", "change_order.job_id", "change_order.number", "change_order_approval.approval_id"])
    .where("change_order.id", "=", changeOrderId)
    .executeTakeFirst();
  if (!row) throw new WorkRefusal("change-order-missing");
  return { id: row.id, jobId: row.job_id, number: row.number, approvalId: row.approval_id };
}
