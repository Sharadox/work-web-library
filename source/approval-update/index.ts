import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { normalizeTypedText } from "@sharadox/work-web-library/approval";
import { writeApprovalLinks } from "@sharadox/work-web-library/approval-link-write";
import { lockApproval } from "@sharadox/work-web-library/approval-lock";
import { checkApprovalTransition } from "@sharadox/work-web-library/approval-state";
import { NOTE_MAXIMUM_LENGTH, TITLE_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { ApprovalUpdate } from "@sharadox/work-web-library/approval/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Changes a draft approval, all or nothing: whatever is given replaces what was there (a list as a whole; null removes
 * the description), anything left out stays. Refuses `approval-missing`, `approval-not-draft`, the texts' refusals of
 * `createApproval`, `item-not-in-job` and `task-not-in-job`.
 *
 * @example
 * await updateApproval(database, { approvalId, title: "Fabric and Piping", blockedTaskIds: [taskId] });
 */
export async function updateApproval(
  database: Kysely<WorkDatabase>,
  { approvalId, title, description, itemIds, blockedTaskIds }: ApprovalUpdate,
): Promise<void> {
  const typedTitle =
    title === undefined ? undefined : normalizeTypedText(title, TITLE_MAXIMUM_LENGTH, "approval-title-invalid");
  const typedDescription =
    description === undefined || description === null
      ? description
      : normalizeTypedText(description, NOTE_MAXIMUM_LENGTH, "approval-description-invalid");
  return inTransaction(database, async (transaction) => {
    const approval = await lockApproval(transaction, approvalId);
    if (checkApprovalTransition(approval.state, "send")) throw new WorkRefusal("approval-not-draft");
    if (typedTitle !== undefined)
      await transaction.updateTable("approval").set({ title: typedTitle }).where("id", "=", approvalId).execute();
    if (typedDescription === null)
      await transaction.deleteFrom("approval_description").where("approval_id", "=", approvalId).execute();
    else if (typedDescription !== undefined)
      await transaction
        .insertInto("approval_description")
        .values({ approval_id: approvalId, text: typedDescription })
        .onConflict((conflict) => conflict.column("approval_id").doUpdateSet({ text: typedDescription }))
        .execute();
    await writeApprovalLinks(transaction, approvalId, { itemIds, blockedTaskIds });
  });
}
