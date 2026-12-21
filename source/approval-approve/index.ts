import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { normalizeTypedText } from "@sharadox/work-web-library/approval";
import { lockApproval } from "@sharadox/work-web-library/approval-lock";
import { checkApprovalTransition } from "@sharadox/work-web-library/approval-state";
import { applyChangeOrder } from "@sharadox/work-web-library/change-order-apply";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { ApprovalApprove } from "@sharadox/work-web-library/approval/type";
import type { ChangeOrderApplyOptions } from "@sharadox/work-web-library/change-order/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Approves a sent approval, keeping the proof: `approval_approved` (IP address, user agent), `approval_approved_by`
 * (the Account's Name, Identifier and Email copied, which outlive it) and `approval_approved_account` (the live link).
 * A change order's approval applies the change order in the same transaction (`applyChangeOrder`, with `options`).
 * Refuses `approval-missing`, `approval-not-sent`, `approval-person-invalid`, `approval-proof-invalid`, and for a
 * change order `job-canceled` and the refusals of `applyChangeOrder`.
 *
 * @example
 * await approveApproval(database, { approvalId, accountId, person: { name, identifier, email }, ipAddress, userAgent }, { onApplied });
 */
export async function approveApproval(
  database: Kysely<WorkDatabase>,
  { approvalId, accountId, person, ipAddress, userAgent }: ApprovalApprove,
  options: ChangeOrderApplyOptions = {},
): Promise<void> {
  const copy = {
    name: normalizeTypedText(person.name, 200, "approval-person-invalid"),
    identifier: normalizeTypedText(person.identifier, 200, "approval-person-invalid"),
    email: normalizeTypedText(person.email, 320, "approval-person-invalid"),
  };
  const proof = {
    ip_address: normalizeTypedText(ipAddress, 64, "approval-proof-invalid"),
    user_agent: normalizeTypedText(userAgent.trim().slice(0, 1000), 1000, "approval-proof-invalid"),
  };
  return inTransaction(database, async (transaction) => {
    const approval = await lockApproval(transaction, approvalId);
    const refusal = checkApprovalTransition(approval.state, "approve");
    if (refusal) throw new WorkRefusal(refusal);
    if (approval.changeOrderId) {
      const canceled = await transaction
        .selectFrom("job_canceled")
        .select("id")
        .where("job_id", "=", approval.jobId)
        .executeTakeFirst();
      if (canceled) throw new WorkRefusal("job-canceled");
    }
    const { id } = await transaction
      .insertInto("approval_approved")
      .values({ approval_id: approvalId, ...proof })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("approval_approved_by")
      .values({ approval_approved_id: id, ...copy })
      .execute();
    await transaction
      .insertInto("approval_approved_account")
      .values({ approval_approved_id: id, account_id: accountId })
      .execute();
    if (approval.changeOrderId) await applyChangeOrder(transaction, approval.changeOrderId, options);
  });
}
