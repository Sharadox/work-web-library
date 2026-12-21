import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { approveApproval } from "@sharadox/work-web-library/approval-approve";
import { readApproval } from "@sharadox/work-web-library/approval-read";
import { rejectApproval } from "@sharadox/work-web-library/approval-reject";
import { withdrawApproval } from "@sharadox/work-web-library/approval-withdraw";
import { applyChangeOrder } from "@sharadox/work-web-library/change-order-apply";
import { createChangeOrder } from "@sharadox/work-web-library/change-order-create";
import { sendChangeOrder } from "@sharadox/work-web-library/change-order-send";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestApprovalJob } from "@sharadox/work-web-library/test-approval-data/type";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const person = { name: "Ana Silva", identifier: "ana", email: "ana@example.com" };

async function approve(approvalId: string, extra = {}) {
  const options = { ...EXAMPLE_WORK_OPTIONS, ...extra };
  const accountId = await memory.createAccount();
  await approveApproval(
    memory.database,
    { approvalId, accountId, person, ipAddress: "192.0.2.1", userAgent: "Test" },
    options,
  );
}

async function sentChangeOrder(job: TestApprovalJob) {
  const created = await createChangeOrder(memory.database, {
    jobId: job.jobId,
    addItems: [{ itemTypeId: job.itemTypeId, description: "Cushion 3", quantity: 1 }],
    removeItemIds: [job.itemIds[1]],
    priceChanges: [{ itemId: job.itemIds[0], unitAmount: 6000 }],
  });
  await sendChangeOrder(memory.database, created.changeOrderId);
  return created;
}

const exists = async (table: "item_pending_change" | "item_canceled" | "item_price_manual", itemId: string) =>
  (await memory.database.selectFrom(table).select("id").where("item_id", "=", itemId).executeTakeFirst()) !== undefined;

test("approving a change order applies it in the same transaction", async () => {
  const job = await createTestApprovalJob(memory.database);
  const { changeOrderId, approvalId } = await sentChangeOrder(job);
  const onApplied = vi.fn(async () => {});
  await approve(approvalId, { onApplied });
  const [added] = await memory.database
    .selectFrom("change_order_item_added")
    .select("item_id")
    .where("change_order_id", "=", changeOrderId)
    .execute();
  expect(onApplied).toHaveBeenCalledWith(expect.anything(), {
    changeOrderId,
    jobId: job.jobId,
    addedItemIds: [added!.item_id],
    removedItemIds: [job.itemIds[1]],
    createdTaskIds: [],
    jobDelivered: false,
  });
  expect(await exists("item_pending_change", added!.item_id)).toBe(false);
  expect(await exists("item_canceled", job.itemIds[1])).toBe(true);
  expect(await exists("item_price_manual", job.itemIds[0])).toBe(true);
  const price = await memory.database
    .selectFrom("item_price")
    .select("unit_amount")
    .where("item_id", "=", job.itemIds[0])
    .executeTakeFirstOrThrow();
  expect(Number(price.unit_amount)).toBe(6000);
  const canceledTasks = await memory.database
    .selectFrom("task_canceled")
    .select("task_id")
    .where("task_id", "in", [...job.taskIds, job.jobTaskId])
    .execute();
  expect(canceledTasks).toEqual([{ task_id: job.taskIds[1] }]);
  const applied = await memory.database
    .selectFrom("change_order_applied")
    .select("id")
    .where("change_order_id", "=", changeOrderId)
    .execute();
  expect(applied).toHaveLength(1);
  expect((await readApproval(memory.database, approvalId))?.state).toBe("approved");
});

test("a throw in onApplied undoes the whole approval", async () => {
  const job = await createTestApprovalJob(memory.database);
  const { approvalId } = await sentChangeOrder(job);
  await expect(
    approve(approvalId, {
      onApplied: async () => {
        throw new Error("payment requests failed");
      },
    }),
  ).rejects.toThrow("payment requests failed");
  expect((await readApproval(memory.database, approvalId))?.state).toBe("sent");
  expect(await exists("item_canceled", job.itemIds[1])).toBe(false);
});

test("applies a price change to an unpriced item, and a removal another change order already made", async () => {
  const job = await createTestApprovalJob(memory.database);
  await memory.database.deleteFrom("item_price").where("item_id", "=", job.itemIds[0]).execute();
  const first = await createChangeOrder(memory.database, {
    jobId: job.jobId,
    removeItemIds: [job.itemIds[1]],
    priceChanges: [{ itemId: job.itemIds[0], unitAmount: 4000 }],
  });
  const second = await createChangeOrder(memory.database, { jobId: job.jobId, removeItemIds: [job.itemIds[1]] });
  for (const { changeOrderId, approvalId } of [first, second]) {
    await sendChangeOrder(memory.database, changeOrderId);
    await approve(approvalId);
  }
  const price = await memory.database
    .selectFrom("item_price")
    .select(["unit_amount", "tax_rate_id"])
    .where("item_id", "=", job.itemIds[0])
    .executeTakeFirstOrThrow();
  expect([Number(price.unit_amount), price.tax_rate_id]).toEqual([4000, job.taxRateId]);
  expect(await exists("item_canceled", job.itemIds[1])).toBe(true);
});

test("refuses applying twice, a missing change order, and approving on a canceled job", async () => {
  const job = await createTestApprovalJob(memory.database);
  const { changeOrderId, approvalId } = await sentChangeOrder(job);
  await expect(applyChangeOrder(memory.database, randomUUID(), EXAMPLE_WORK_OPTIONS)).rejects.toThrow(
    "change-order-missing",
  );
  await memory.database.insertInto("job_canceled").values({ job_id: job.jobId, reason_text: "Gone" }).execute();
  await expect(approve(approvalId)).rejects.toThrow("job-canceled");
  await memory.database.deleteFrom("job_canceled").where("job_id", "=", job.jobId).execute();
  await approve(approvalId);
  await expect(applyChangeOrder(memory.database, changeOrderId, EXAMPLE_WORK_OPTIONS)).rejects.toThrow(
    "change-order-applied",
  );
});

test("rejecting or withdrawing a change order deletes the items it would have added", async () => {
  const job = await createTestApprovalJob(memory.database);
  const rejected = await sentChangeOrder(job);
  const withdrawn = await sentChangeOrder(job);
  await rejectApproval(memory.database, { approvalId: rejected.approvalId, comment: "Too expensive" });
  await withdrawApproval(memory.database, withdrawn.approvalId);
  const items = await memory.database.selectFrom("item").select("id").where("job_id", "=", job.jobId).execute();
  expect(items.map(({ id }) => id).sort()).toEqual([...job.itemIds].sort());
  expect(await exists("item_canceled", job.itemIds[1])).toBe(false);
});

test("applying makes the added items' tasks, and cancels the removed ones' like canceling a task does", async () => {
  const job = await createTestApprovalJob(memory.database);
  await memory.database
    .insertInto("task_template")
    .values({ item_type_id: job.itemTypeId, key: "sewing", task_type_id: job.taskTypeId, position: 0 })
    .execute();
  await memory.database.insertInto("task_hold").values({ task_id: job.taskIds[1], reason_text: "Fabric" }).execute();
  for (const task_id of [job.taskIds[0], job.jobTaskId]) {
    await memory.database.insertInto("task_started").values({ task_id }).execute();
    await memory.database.insertInto("task_finished").values({ task_id }).execute();
  }
  const removal = await createChangeOrder(memory.database, { jobId: job.jobId, removeItemIds: [job.itemIds[1]] });
  await sendChangeOrder(memory.database, removal.changeOrderId);
  const onApplied = vi.fn(async () => {});
  await approve(removal.approvalId, { onApplied });
  // The removed item's task was on hold: canceling it deletes the hold, and the job, with nothing left, is delivered.
  expect(onApplied).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ jobDelivered: true }));
  expect(
    await memory.database.selectFrom("task_hold").select("id").where("task_id", "=", job.taskIds[1]).execute(),
  ).toEqual([]);
  expect(
    await memory.database.selectFrom("job_delivered").select("id").where("job_id", "=", job.jobId).execute(),
  ).toHaveLength(1);

  const other = await createTestApprovalJob(memory.database);
  await memory.database
    .insertInto("task_template")
    .values({ item_type_id: other.itemTypeId, key: "sewing", task_type_id: other.taskTypeId, position: 0 })
    .execute();
  const addition = await createChangeOrder(memory.database, {
    jobId: other.jobId,
    addItems: [{ itemTypeId: other.itemTypeId, description: "Cushion 3", quantity: 1 }],
  });
  await sendChangeOrder(memory.database, addition.changeOrderId);
  await approve(addition.approvalId, { onApplied });
  const [{ item_id: addedId }] = (await memory.database
    .selectFrom("change_order_item_added")
    .select("item_id")
    .where("change_order_id", "=", addition.changeOrderId)
    .execute()) as [{ item_id: string }];
  const made = await memory.database.selectFrom("task_item").select("task_id").where("item_id", "=", addedId).execute();
  expect(made).toHaveLength(1);
  expect(onApplied).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.objectContaining({ createdTaskIds: [made[0]!.task_id], jobDelivered: false }),
  );
});
