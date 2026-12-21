import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { TestApprovalJob, TestApprovalJobOptions } from "@sharadox/work-web-library/test-approval-data/type";

const HASH = "0".repeat(64);

/**
 * Makes a job for approval and change order tests, straight in the tables: a tax rate (23%), an item type with a base
 * price (€100) and one without, a task type, two priced items (2 × €50 and 1 × €30) with one task each, and an
 * accepted quotation (unless `accepted: false`); `canceled: true` cancels the job.
 *
 * @example
 * const job = await createTestApprovalJob(memory.database);
 * await createApproval(memory.database, { jobId: job.jobId, title: "Fabric", kind: "material" });
 */
export function createTestApprovalJob(
  database: Kysely<WorkDatabase>,
  { accepted = true, canceled = false }: TestApprovalJobOptions = {},
): Promise<TestApprovalJob> {
  return database.transaction().execute(async (transaction) => {
    const insertId = async <Table extends keyof WorkDatabase>(table: Table, values: object) =>
      (
        await transaction
          .insertInto(table)
          .values(values as never)
          .returning("id" as never)
          .executeTakeFirstOrThrow()
      ).id as string;
    const taxRateId = await insertId("tax_rate", { identifier: `tax-${randomUUID()}`, basis_points: 2300 });
    const itemType = async (basePrice: number | null) => {
      const id = await insertId("item_type", { identifier: `type-${randomUUID()}`, tax_rate_id: taxRateId });
      await transaction.insertInto("item_type_unit_piece").values({ item_type_id: id }).execute();
      await transaction.insertInto("item_type_withdrawal_service").values({ item_type_id: id }).execute();
      if (basePrice !== null)
        await transaction.insertInto("item_type_base_price").values({ item_type_id: id, amount: basePrice }).execute();
      return id;
    };
    const itemTypeId = await itemType(10_000);
    const unpricedItemTypeId = await itemType(null);
    const taskTypeId = await insertId("task_type", { identifier: `task-${randomUUID()}` });
    const jobId = await insertId("job", { client_party_id: randomUUID(), number: randomUUID(), title: "Sofa" });
    const item = async (position: number, quantity: number, unitAmount: number) => {
      const itemId = await insertId("item", {
        job_id: jobId,
        item_type_id: itemTypeId,
        position,
        description: `Cushion ${position + 1}`,
        quantity,
      });
      await transaction
        .insertInto("item_price")
        .values({ item_id: itemId, unit_amount: unitAmount, tax_rate_id: taxRateId })
        .execute();
      const taskId = await insertId("task", { task_type_id: taskTypeId, position: 0 });
      await transaction.insertInto("task_item").values({ task_id: taskId, item_id: itemId }).execute();
      return { itemId, taskId };
    };
    const first = await item(0, 2, 5000);
    const second = await item(1, 1, 3000);
    const jobTaskId = await insertId("task", { task_type_id: taskTypeId, position: 0 });
    await transaction.insertInto("task_job").values({ task_id: jobTaskId, job_id: jobId }).execute();
    if (accepted) {
      const quotationId = await insertId("quotation", {
        job_id: jobId,
        version: 1,
        number: randomUUID(),
        valid_until: "2027-02-01",
        net_amount: 10_569,
        tax_amount: 2431,
        total_amount: 13_000,
      });
      await transaction.insertInto("quotation_sent").values({ quotation_id: quotationId }).execute();
      await transaction
        .insertInto("quotation_accepted")
        .values({
          quotation_id: quotationId,
          typed_name: "Ana Silva",
          ip_address: "192.0.2.1",
          user_agent: "Test",
          terms_sha_256: HASH,
          pdf_sha_256: HASH,
        })
        .execute();
    }
    if (canceled) await transaction.insertInto("job_canceled").values({ job_id: jobId, reason_text: "Gone" }).execute();
    return {
      jobId,
      itemIds: [first.itemId, second.itemId],
      taskIds: [first.taskId, second.taskId],
      jobTaskId,
      itemTypeId,
      unpricedItemTypeId,
      taxRateId,
      taskTypeId,
    };
  });
}
