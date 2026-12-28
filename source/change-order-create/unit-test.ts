import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { readApproval } from "@sharadox/work-web-library/approval-read";
import { createChangeOrder } from "@sharadox/work-web-library/change-order-create";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("creates a numbered change order with its draft approval and pending items", async () => {
  const job = await createTestApprovalJob(memory.database);
  const created = await createChangeOrder(memory.database, {
    jobId: job.jobId,
    title: "Third Cushion",
    addItems: [
      { itemTypeId: job.itemTypeId, description: " Cushion 3 ", quantity: 1 },
      { itemTypeId: job.unpricedItemTypeId, description: "Piping", quantity: 2.5, unitAmount: 1999 },
    ],
    removeItemIds: [job.itemIds[1], job.itemIds[1]],
    priceChanges: [{ itemId: job.itemIds[0], unitAmount: 6000 }],
  });
  expect(created.number).toBe(1);
  expect(await readApproval(memory.database, created.approvalId)).toMatchObject({
    jobId: job.jobId,
    title: "Third Cushion",
    kind: "change-order",
    state: "draft",
    changeOrderId: created.changeOrderId,
  });
  const added = await memory.database
    .selectFrom("item")
    .innerJoin("item_pending_change", "item_pending_change.item_id", "item.id")
    .innerJoin("item_price", "item_price.item_id", "item.id")
    .leftJoin("item_price_manual", "item_price_manual.item_id", "item.id")
    .select(["item.description", "item.position", "item_price.unit_amount", "item_price_manual.id as manual"])
    .where("item_pending_change.change_order_id", "=", created.changeOrderId)
    .orderBy("item.position")
    .execute();
  expect(added.map((row) => [row.description, row.position, Number(row.unit_amount), row.manual !== null])).toEqual([
    ["Cushion 3", 2, 10_000, false],
    ["Piping", 3, 1999, true],
  ]);
  const repriced = await memory.database
    .selectFrom("change_order_price_changed")
    .select(["unit_amount_before", "unit_amount_after"])
    .where("change_order_id", "=", created.changeOrderId)
    .executeTakeFirstOrThrow();
  expect([Number(repriced.unit_amount_before), Number(repriced.unit_amount_after)]).toEqual([5000, 6000]);
  const removed = await memory.database
    .selectFrom("change_order_item_removed")
    .select("item_id")
    .where("change_order_id", "=", created.changeOrderId)
    .execute();
  expect(removed).toEqual([{ item_id: job.itemIds[1] }]);
  const second = await createChangeOrder(memory.database, { jobId: job.jobId, removeItemIds: [job.itemIds[1]] });
  expect(second.number).toBe(2);
  expect(await readApproval(memory.database, second.approvalId)).toMatchObject({ title: "Sofa" });
});

test("reprices an item that had no price from nothing", async () => {
  const job = await createTestApprovalJob(memory.database);
  await memory.database.deleteFrom("item_price").where("item_id", "=", job.itemIds[0]).execute();
  const { changeOrderId } = await createChangeOrder(memory.database, {
    jobId: job.jobId,
    priceChanges: [{ itemId: job.itemIds[0], unitAmount: 4000 }],
  });
  const row = await memory.database
    .selectFrom("change_order_price_changed")
    .select("unit_amount_before")
    .where("change_order_id", "=", changeOrderId)
    .executeTakeFirstOrThrow();
  expect(Number(row.unit_amount_before)).toBe(0);
});

test("refuses a job that is missing, not accepted or canceled", async () => {
  const draft = await createTestApprovalJob(memory.database, { accepted: false });
  const canceled = await createTestApprovalJob(memory.database, { canceled: true });
  const removeItemIds = [draft.itemIds[0]];
  await expect(createChangeOrder(memory.database, { jobId: randomUUID(), removeItemIds })).rejects.toThrow(
    "job-missing",
  );
  await expect(createChangeOrder(memory.database, { jobId: draft.jobId, removeItemIds })).rejects.toThrow(
    "job-not-accepted",
  );
  await expect(
    createChangeOrder(memory.database, { jobId: canceled.jobId, removeItemIds: [canceled.itemIds[0]] }),
  ).rejects.toThrow("job-canceled");
});

test("refuses wrong changes", async () => {
  const job = await createTestApprovalJob(memory.database);
  const other = await createTestApprovalJob(memory.database);
  const jobId = job.jobId;
  const add = { itemTypeId: job.itemTypeId, description: "Cushion", quantity: 1 };
  const refusals: [Parameters<typeof createChangeOrder>[1], string][] = [
    [{ jobId }, "change-order-empty"],
    [{ jobId, addItems: [], removeItemIds: [], priceChanges: [] }, "change-order-empty"],
    [{ jobId, title: " ", addItems: [add] }, "approval-title-invalid"],
    [{ jobId, addItems: [{ ...add, description: "" }] }, "item-description-invalid"],
    [{ jobId, addItems: [{ ...add, quantity: 0 }] }, "item-quantity-invalid"],
    [{ jobId, addItems: [{ ...add, quantity: 1.0005 }] }, "item-quantity-invalid"],
    [{ jobId, addItems: [{ ...add, quantity: Number.POSITIVE_INFINITY }] }, "item-quantity-invalid"],
    [{ jobId, addItems: [{ ...add, quantity: 1e10 }] }, "item-quantity-invalid"],
    [{ jobId, addItems: [{ ...add, unitAmount: -1 }] }, "item-amount-invalid"],
    [{ jobId, addItems: [{ ...add, unitAmount: 1.5 }] }, "item-amount-invalid"],
    [{ jobId, priceChanges: [{ itemId: job.itemIds[0], unitAmount: -5 }] }, "item-amount-invalid"],
    [{ jobId, addItems: [{ ...add, itemTypeId: randomUUID() }] }, "item-type-missing"],
    [{ jobId, addItems: [{ ...add, itemTypeId: job.unpricedItemTypeId }] }, "item-price-missing"],
    [{ jobId, removeItemIds: [other.itemIds[0]] }, "item-not-in-job"],
    [{ jobId, priceChanges: [{ itemId: randomUUID(), unitAmount: 1 }] }, "item-not-in-job"],
    [
      { jobId, removeItemIds: [job.itemIds[0]], priceChanges: [{ itemId: job.itemIds[0], unitAmount: 1 }] },
      "change-order-conflict",
    ],
    [
      {
        jobId,
        priceChanges: [
          { itemId: job.itemIds[0], unitAmount: 1 },
          { itemId: job.itemIds[0], unitAmount: 2 },
        ],
      },
      "change-order-conflict",
    ],
  ];
  for (const [input, reason] of refusals)
    await expect(createChangeOrder(memory.database, input)).rejects.toThrow(reason);
  const changeOrders = await memory.database
    .selectFrom("change_order")
    .select("id")
    .where("job_id", "=", jobId)
    .execute();
  expect(changeOrders).toEqual([]);
});

test("refuses removing or repricing a canceled item or one still pending", async () => {
  const job = await createTestApprovalJob(memory.database);
  await memory.database.insertInto("item_canceled").values({ item_id: job.itemIds[1] }).execute();
  await expect(
    createChangeOrder(memory.database, { jobId: job.jobId, removeItemIds: [job.itemIds[1]] }),
  ).rejects.toThrow("item-not-active");
  const { changeOrderId } = await createChangeOrder(memory.database, {
    jobId: job.jobId,
    addItems: [{ itemTypeId: job.itemTypeId, description: "Cushion 3", quantity: 1 }],
  });
  const pending = await memory.database
    .selectFrom("item_pending_change")
    .select("item_id")
    .where("change_order_id", "=", changeOrderId)
    .executeTakeFirstOrThrow();
  await expect(
    createChangeOrder(memory.database, {
      jobId: job.jobId,
      priceChanges: [{ itemId: pending.item_id, unitAmount: 1 }],
    }),
  ).rejects.toThrow("item-not-active");
});
