import type { Kysely } from "kysely";
import { selectApprovals, toApprovalSummary } from "@sharadox/work-web-library/approval-select";
import type { ApprovalListInput, ApprovalSummary } from "@sharadox/work-web-library/approval/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * A job's approvals as lists show them, oldest first (a job has a handful, so the list isn't paged), optionally only
 * those in one state.
 *
 * @example
 * const waiting = await listApprovals(database, { jobId, state: "sent" });
 */
export async function listApprovals(
  database: Kysely<WorkDatabase>,
  { jobId, state }: ApprovalListInput,
): Promise<ApprovalSummary[]> {
  const rows = await selectApprovals(database)
    .where("approval.job_id", "=", jobId)
    .orderBy("approval.created_at")
    .orderBy("approval.id")
    .execute();
  const summaries = rows.map(toApprovalSummary);
  return state ? summaries.filter((summary) => summary.state === state) : summaries;
}
