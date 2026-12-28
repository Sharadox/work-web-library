import type { Kysely } from "kysely";
import { checkText } from "@sharadox/work-web-library/value-check";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { APPROVAL_KIND_TABLES } from "@sharadox/work-web-library/approval";
import { writeApprovalLinks } from "@sharadox/work-web-library/approval-link-write";
import { NOTE_MAXIMUM_LENGTH, TITLE_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { ApprovalCreate } from "@sharadox/work-web-library/approval/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Creates a draft approval of a job, its kind, the items it concerns and the tasks waiting for it, all or nothing, and
 * returns its id. Refuses `job-missing`, `approval-title-invalid` (1 to 200 characters), `approval-description-invalid`
 * (up to 10,000), and `item-not-in-job` or `task-not-in-job` for one of another job.
 *
 * @example
 * const approvalId = await createApproval(database, { jobId, title: "Fabric for the Sofa", kind: "material", itemIds: [itemId], blockedTaskIds: [upholsteryTaskId] });
 */
export async function createApproval(
  database: Kysely<WorkDatabase>,
  { jobId, title, description, kind, itemIds, blockedTaskIds }: ApprovalCreate,
): Promise<string> {
  const typedTitle = checkText(title, TITLE_MAXIMUM_LENGTH, "approval-title-invalid");
  const typedDescription =
    description === undefined ? undefined : checkText(description, NOTE_MAXIMUM_LENGTH, "approval-description-invalid");
  return inTransaction(database, async (transaction) => {
    const job = await transaction.selectFrom("job").select("id").where("id", "=", jobId).executeTakeFirst();
    if (!job) throw new WorkRefusal("job-missing");
    const { id } = await transaction
      .insertInto("approval")
      .values({ job_id: jobId, title: typedTitle })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction.insertInto(APPROVAL_KIND_TABLES[kind]).values({ approval_id: id }).execute();
    if (typedDescription !== undefined)
      await transaction
        .insertInto("approval_description")
        .values({ approval_id: id, text: typedDescription })
        .execute();
    await writeApprovalLinks(transaction, id, { itemIds, blockedTaskIds });
    return id;
  });
}
