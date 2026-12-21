import type { Kysely } from "kysely";
import { selectApprovals, toApprovalSummary } from "@sharadox/work-web-library/approval-select";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { ApprovalSummary } from "@sharadox/work-web-library/approval/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Locks an approval's row for the rest of the transaction and reads its summary (state, kind, change order), so two
 * answers at once never both pass their checks. Refuses `approval-missing`.
 *
 * @example
 * const approval = await lockApproval(transaction, approvalId);
 */
export async function lockApproval(transaction: Kysely<WorkDatabase>, approvalId: string): Promise<ApprovalSummary> {
  const row = await selectApprovals(transaction).where("approval.id", "=", approvalId).forUpdate().executeTakeFirst();
  if (!row) throw new WorkRefusal("approval-missing");
  return toApprovalSummary(row);
}
