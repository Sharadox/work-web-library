import type { Kysely } from "kysely";
import { selectApprovals, toApprovalSummary } from "@sharadox/work-web-library/approval-select";
import type { Approval } from "@sharadox/work-web-library/approval/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * One approval with everything about it: its kind, state (from its facts), description, items, blocked tasks, change
 * order, when each fact happened, the proof once approved and the comment once rejected; null when there is none.
 *
 * @example
 * const approval = await readApproval(database, approvalId);
 * if (approval?.state === "approved") show(approval.approved);
 */
export async function readApproval(database: Kysely<WorkDatabase>, approvalId: string): Promise<Approval | null> {
  const row = await selectApprovals(database).where("approval.id", "=", approvalId).executeTakeFirst();
  if (!row) return null;
  const at = async (table: "approval_sent" | "approval_withdrawn") =>
    (await database.selectFrom(table).select("created_at").where("approval_id", "=", approvalId).executeTakeFirst())
      ?.created_at ?? null;
  const [description, items, tasks, sentAt, withdrawnAt, approved, rejected] = await Promise.all([
    database.selectFrom("approval_description").select("text").where("approval_id", "=", approvalId).executeTakeFirst(),
    database
      .selectFrom("approval_item")
      .select("item_id")
      .where("approval_id", "=", approvalId)
      .orderBy("id")
      .execute(),
    database
      .selectFrom("approval_blocks_task")
      .select("task_id")
      .where("approval_id", "=", approvalId)
      .orderBy("id")
      .execute(),
    at("approval_sent"),
    at("approval_withdrawn"),
    database
      .selectFrom("approval_approved")
      .innerJoin("approval_approved_by", "approval_approved_by.approval_approved_id", "approval_approved.id")
      .leftJoin("approval_approved_account", "approval_approved_account.approval_approved_id", "approval_approved.id")
      .select([
        "approval_approved.ip_address",
        "approval_approved.user_agent",
        "approval_approved.created_at",
        "approval_approved_by.name",
        "approval_approved_by.identifier",
        "approval_approved_by.email",
        "approval_approved_account.account_id",
      ])
      .where("approval_approved.approval_id", "=", approvalId)
      .executeTakeFirst(),
    database
      .selectFrom("approval_rejected")
      .select(["comment_text", "created_at"])
      .where("approval_id", "=", approvalId)
      .executeTakeFirst(),
  ]);
  const { createdAt, ...summary } = toApprovalSummary(row);
  return {
    ...summary,
    description: description?.text ?? null,
    itemIds: items.map(({ item_id }) => item_id),
    blockedTaskIds: tasks.map(({ task_id }) => task_id),
    createdAt,
    sentAt,
    approvedAt: approved?.created_at ?? null,
    rejectedAt: rejected?.created_at ?? null,
    withdrawnAt,
    approved: approved
      ? {
          name: approved.name,
          identifier: approved.identifier,
          email: approved.email,
          accountId: approved.account_id,
          ipAddress: approved.ip_address,
          userAgent: approved.user_agent,
          approvedAt: approved.created_at,
        }
      : null,
    rejected: rejected ? { comment: rejected.comment_text, rejectedAt: rejected.created_at } : null,
  };
}
