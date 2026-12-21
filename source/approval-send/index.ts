import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockApproval } from "@sharadox/work-web-library/approval-lock";
import { checkApprovalTransition } from "@sharadox/work-web-library/approval-state";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Marks a draft approval sent (`approval_sent`): the client can answer it from now on, and the platform emails them
 * (`approval-requested`). Refuses `approval-missing` and `approval-not-draft`.
 *
 * @example
 * await sendApproval(database, approvalId);
 */
export async function sendApproval(database: Kysely<WorkDatabase>, approvalId: string): Promise<void> {
  return inTransaction(database, async (transaction) => {
    const approval = await lockApproval(transaction, approvalId);
    const refusal = checkApprovalTransition(approval.state, "send");
    if (refusal) throw new WorkRefusal(refusal);
    await transaction.insertInto("approval_sent").values({ approval_id: approvalId }).execute();
  });
}
