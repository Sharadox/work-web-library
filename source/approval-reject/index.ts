import type { Kysely } from "kysely";
import { checkText } from "@sharadox/work-web-library/value-check";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { APPROVAL_COMMENT_MAXIMUM_LENGTH } from "@sharadox/work-web-library/approval";
import { lockApproval } from "@sharadox/work-web-library/approval-lock";
import { checkApprovalTransition } from "@sharadox/work-web-library/approval-state";
import { deletePendingItems } from "@sharadox/work-web-library/change-order-pending-delete";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { ApprovalReject } from "@sharadox/work-web-library/approval/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Rejects a sent approval with the client's comment (`approval_rejected`). A change order's approval rejected deletes
 * the items the change order would have added (they never joined the job). Refuses `approval-missing`,
 * `approval-not-sent` and `approval-comment-invalid` (1 to 2000 characters).
 *
 * @example
 * await rejectApproval(database, { approvalId, comment: "Too dark for the room" });
 */
export async function rejectApproval(
  database: Kysely<WorkDatabase>,
  { approvalId, comment }: ApprovalReject,
): Promise<void> {
  const typed = checkText(comment, APPROVAL_COMMENT_MAXIMUM_LENGTH, "approval-comment-invalid");
  return inTransaction(database, async (transaction) => {
    const approval = await lockApproval(transaction, approvalId);
    const refusal = checkApprovalTransition(approval.state, "reject");
    if (refusal) throw new WorkRefusal(refusal);
    await transaction
      .insertInto("approval_rejected")
      .values({ approval_id: approvalId, comment_text: typed })
      .execute();
    if (approval.changeOrderId) await deletePendingItems(transaction, approval.changeOrderId);
  });
}
