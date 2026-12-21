import type { Kysely } from "kysely";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import { checkText } from "@sharadox/work-web-library/value-check";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { createApproval } from "@sharadox/work-web-library/approval-create";
import { lockJob } from "@sharadox/work-web-library/job-lock";
import { checkChangeOrderChanges, writeChangeOrderChanges } from "@sharadox/work-web-library/change-order-write";
import { TITLE_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import type { ChangeOrderCreate, ChangeOrderCreated } from "@sharadox/work-web-library/change-order/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Creates a change order of an accepted job, all or nothing: the next number of the job's change orders, its draft
 * approval (kind `change-order`, titled `title` or the job's title), the items it adds (waiting for it), the items it
 * removes and the new unit prices. Nothing changes the job until its approval is approved. Refuses `job-missing`,
 * `job-not-accepted`, `job-canceled`, `approval-title-invalid` and the refusals of `checkChangeOrderChanges` and
 * `writeChangeOrderChanges`.
 *
 * @example
 * const { changeOrderId, approvalId, number } = await createChangeOrder(database, { jobId, addItems: [{ itemTypeId, description: "Third Cushion", quantity: 1 }] });
 */
export async function createChangeOrder(
  database: Kysely<WorkDatabase>,
  { jobId, title, ...changes }: ChangeOrderCreate,
): Promise<ChangeOrderCreated> {
  const typedTitle = title === undefined ? undefined : checkText(title, TITLE_MAXIMUM_LENGTH, "approval-title-invalid");
  const checked = checkChangeOrderChanges(changes);
  return inTransaction(database, async (transaction) => {
    const job = await lockJob(transaction, jobId);
    if (!job.accepted) throw new WorkRefusal("job-not-accepted");
    const { last } = await transaction
      .selectFrom("change_order")
      .select((expression) => expression.fn.max("number").as("last"))
      .where("job_id", "=", jobId)
      .executeTakeFirstOrThrow();
    const number = (last ?? 0) + 1;
    const { id: changeOrderId } = await transaction
      .insertInto("change_order")
      .values({ job_id: jobId, number })
      .returning("id")
      .executeTakeFirstOrThrow();
    const approvalId = await createApproval(transaction, {
      jobId,
      title: typedTitle ?? job.title,
      kind: "change-order",
    });
    await transaction
      .insertInto("change_order_approval")
      .values({ change_order_id: changeOrderId, approval_id: approvalId })
      .execute();
    await writeChangeOrderChanges(transaction, { changeOrderId, jobId }, checked);
    return { changeOrderId, number, approvalId };
  });
}
