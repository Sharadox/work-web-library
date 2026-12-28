import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import {
  addTestItemType,
  addTestQuotation,
  addTestTask,
  addTestTaxRate,
} from "@sharadox/work-web-library/test-job-fixture";
import { createTestQuotationJob } from "@sharadox/work-web-library/test-quotation-job";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { TestApprovalJob, TestApprovalJobOptions } from "@sharadox/work-web-library/test-approval-data/type";

/**
 * Makes a job for approval and change order tests, straight in the tables (from the shared test fixtures): a tax rate
 * (23%), an item type with a base price (€100) and one without, a task type, two priced items (2 × €50 and 1 × €30)
 * with one task each, a job task, and an accepted quotation (unless `accepted: false`); `canceled: true` cancels the
 * job.
 *
 * @example
 * const job = await createTestApprovalJob(memory.database);
 * await createApproval(memory.database, { jobId: job.jobId, title: "Fabric", kind: "material" });
 */
export function createTestApprovalJob(
  database: Kysely<WorkDatabase>,
  { accepted = true, canceled = false }: TestApprovalJobOptions = {},
): Promise<TestApprovalJob> {
  return inTransaction(database, async (transaction) => {
    const taxRateId = await addTestTaxRate(transaction, 2300);
    const itemTypeId = await addTestItemType(transaction, { taxRateId, withdrawal: "service", basePrice: 10_000 });
    const unpricedItemTypeId = await addTestItemType(transaction, { taxRateId, withdrawal: "service" });
    const { id: taskTypeId } = await transaction
      .insertInto("task_type")
      .values({ identifier: `task-${randomUUID()}` })
      .returning("id")
      .executeTakeFirstOrThrow();
    const { jobId, itemIds } = await createTestQuotationJob(transaction, {
      title: "Sofa",
      items: [
        { description: "Cushion 1", quantity: 2, unitAmount: 5000, itemTypeId },
        { description: "Cushion 2", quantity: 1, unitAmount: 3000, itemTypeId },
      ],
    });
    const taskIds = [
      await addTestTask(transaction, { itemId: itemIds[0]! }, taskTypeId),
      await addTestTask(transaction, { itemId: itemIds[1]! }, taskTypeId),
    ] as [string, string];
    const jobTaskId = await addTestTask(transaction, { jobId }, taskTypeId);
    if (accepted) await addTestQuotation(transaction, jobId, ["sent", "accepted"]);
    if (canceled) await transaction.insertInto("job_canceled").values({ job_id: jobId, reason_text: "Gone" }).execute();
    return {
      jobId,
      itemIds: [itemIds[0]!, itemIds[1]!],
      taskIds,
      jobTaskId,
      itemTypeId,
      unpricedItemTypeId,
      taxRateId,
      taskTypeId,
    };
  });
}
