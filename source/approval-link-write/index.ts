import type { Kysely } from "kysely";
import { databaseErrorCode } from "@sharadox/database-web-library/database-error-code";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Runs an insert, turning the triggers' same-job refusal (`23514`, which a missing row also meets first) into
 * `reason`.
 */
async function insertOrRefuse(insert: () => Promise<unknown>, reason: string): Promise<void> {
  try {
    await insert();
  } catch (error) {
    if (databaseErrorCode(error) === "23514") throw new WorkRefusal(reason);
    throw error;
  }
}

/**
 * Replaces the items an approval concerns and the tasks waiting for it, each list given replacing the old one (one
 * left out stays). Refuses `item-not-in-job` or `task-not-in-job` for one that isn't of the approval's job.
 *
 * @example
 * await writeApprovalLinks(transaction, approvalId, { itemIds: [itemId], blockedTaskIds: [taskId] });
 */
export async function writeApprovalLinks(
  transaction: Kysely<WorkDatabase>,
  approvalId: string,
  { itemIds, blockedTaskIds }: { itemIds?: readonly string[]; blockedTaskIds?: readonly string[] },
): Promise<void> {
  if (itemIds) {
    await transaction.deleteFrom("approval_item").where("approval_id", "=", approvalId).execute();
    const unique = [...new Set(itemIds)];
    if (unique.length > 0)
      await insertOrRefuse(
        () =>
          transaction
            .insertInto("approval_item")
            .values(unique.map((item_id) => ({ approval_id: approvalId, item_id })))
            .execute(),
        "item-not-in-job",
      );
  }
  if (blockedTaskIds) {
    await transaction.deleteFrom("approval_blocks_task").where("approval_id", "=", approvalId).execute();
    const unique = [...new Set(blockedTaskIds)];
    if (unique.length > 0)
      await insertOrRefuse(
        () =>
          transaction
            .insertInto("approval_blocks_task")
            .values(unique.map((task_id) => ({ approval_id: approvalId, task_id })))
            .execute(),
        "task-not-in-job",
      );
  }
}
