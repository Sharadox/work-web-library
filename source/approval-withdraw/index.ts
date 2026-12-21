import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockApproval } from "@sharadox/work-web-library/approval-lock";
import { checkApprovalTransition } from "@sharadox/work-web-library/approval-state";
import { deletePendingItems } from "@sharadox/work-web-library/change-order-pending-delete";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Withdraws a draft or sent approval (`approval_withdrawn`): it is no longer asked, and the tasks it blocked stop
 * waiting for it. A change order's approval withdrawn deletes the items it would have added. Refuses
 * `approval-missing` and `approval-not-open`.
 *
 * @example
 * await withdrawApproval(database, approvalId);
 */
export async function withdrawApproval(database: Kysely<WorkDatabase>, approvalId: string): Promise<void> {
  return inTransaction(database, async (transaction) => {
    const approval = await lockApproval(transaction, approvalId);
    const refusal = checkApprovalTransition(approval.state, "withdraw");
    if (refusal) throw new WorkRefusal(refusal);
    await transaction.insertInto("approval_withdrawn").values({ approval_id: approvalId }).execute();
    if (approval.changeOrderId) await deletePendingItems(transaction, approval.changeOrderId);
  });
}
