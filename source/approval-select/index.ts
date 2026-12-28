import { sql, type Kysely } from "kysely";
import { readApprovalState } from "@sharadox/work-web-library/approval-state";
import type { ApprovalKind, ApprovalSummary } from "@sharadox/work-web-library/approval/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

const has = (table: string) => sql<boolean>`exists (select 1 from ${sql.table(table)} where approval_id = approval.id)`;

/**
 * Approvals with what their summaries need (title, kind, the four facts, their change order), one row each, for
 * `toApprovalSummary`: the query lists, reads and locks start from.
 *
 * @example
 * const rows = await selectApprovals(database).where("approval.job_id", "=", jobId).execute();
 */
export function selectApprovals(database: Kysely<WorkDatabase>) {
  return database.selectFrom("approval").select([
    "approval.id",
    "approval.job_id",
    "approval.title",
    "approval.created_at",
    sql<ApprovalKind>`case
        when exists (select 1 from approval_material where approval_id = approval.id) then 'material'
        when exists (select 1 from approval_sample where approval_id = approval.id) then 'sample'
        when exists (select 1 from approval_design where approval_id = approval.id) then 'design'
        else 'change-order' end`.as("kind"),
    has("approval_sent").as("sent"),
    has("approval_approved").as("approved"),
    has("approval_rejected").as("rejected"),
    has("approval_withdrawn").as("withdrawn"),
    sql<string | null>`(select change_order_id from change_order_approval where approval_id = approval.id)`.as(
      "change_order_id",
    ),
  ]);
}

/** One row of `selectApprovals`. */
export type ApprovalRow = Awaited<ReturnType<ReturnType<typeof selectApprovals>["executeTakeFirstOrThrow"]>>;

/**
 * An approval's summary from its row, its state read from its facts.
 *
 * @example
 * const summaries = rows.map(toApprovalSummary);
 */
export function toApprovalSummary(row: ApprovalRow): ApprovalSummary {
  return {
    id: row.id,
    jobId: row.job_id,
    title: row.title,
    kind: row.kind,
    state: readApprovalState(row),
    changeOrderId: row.change_order_id,
    createdAt: row.created_at,
  };
}
