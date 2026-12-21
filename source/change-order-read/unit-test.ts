import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { approveApproval } from "@sharadox/work-web-library/approval-approve";
import { createChangeOrder } from "@sharadox/work-web-library/change-order-create";
import { readChangeOrder } from "@sharadox/work-web-library/change-order-read";
import { sendChangeOrder } from "@sharadox/work-web-library/change-order-send";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const euros = (amount: number) => createMoney(amount, "EUR");
const options = { currency: "EUR" };

test("reads a change order's lines and the lines' sum before and after, applied or not", async () => {
  const job = await createTestApprovalJob(memory.database);
  const { changeOrderId, approvalId, number } = await createChangeOrder(memory.database, {
    jobId: job.jobId,
    title: "Third Cushion",
    addItems: [
      { itemTypeId: job.itemTypeId, description: "Cushion 3", quantity: 1 },
      { itemTypeId: job.unpricedItemTypeId, description: "Piping", quantity: 2.5, unitAmount: 1999 },
    ],
    removeItemIds: [job.itemIds[1]],
    priceChanges: [{ itemId: job.itemIds[0], unitAmount: 6000 }],
  });
  const read = await readChangeOrder(memory.database, changeOrderId, options);
  expect(read).toMatchObject({
    id: changeOrderId,
    jobId: job.jobId,
    number,
    approvalId,
    title: "Third Cushion",
    state: "draft",
    applied: false,
    removedItems: [
      {
        itemId: job.itemIds[1],
        description: "Cushion 2",
        quantity: 1,
        unitAmount: euros(3000),
        lineAmount: euros(3000),
      },
    ],
    repricedItems: [
      {
        itemId: job.itemIds[0],
        description: "Cushion 1",
        quantity: 2,
        unitAmountBefore: euros(5000),
        unitAmountAfter: euros(6000),
        lineAmountBefore: euros(10_000),
        lineAmountAfter: euros(12_000),
      },
    ],
    totalBefore: euros(13_000),
    totalAfter: euros(26_998),
    difference: euros(13_998),
  });
  expect(
    read?.addedItems.map(({ itemTypeId, quantity, unitAmount, manual, lineAmount }) => ({
      itemTypeId,
      quantity,
      unitAmount,
      manual,
      lineAmount,
    })),
  ).toEqual([
    { itemTypeId: job.itemTypeId, quantity: 1, unitAmount: euros(10_000), manual: false, lineAmount: euros(10_000) },
    {
      itemTypeId: job.unpricedItemTypeId,
      quantity: 2.5,
      unitAmount: euros(1999),
      manual: true,
      lineAmount: euros(4998),
    },
  ]);
  await sendChangeOrder(memory.database, changeOrderId);
  const accountId = await memory.createAccount();
  await approveApproval(memory.database, {
    approvalId,
    accountId,
    person: { name: "Ana", identifier: "ana", email: "ana@example.com" },
    ipAddress: "192.0.2.1",
    userAgent: "Test",
  });
  expect(await readChangeOrder(memory.database, changeOrderId, options)).toMatchObject({
    state: "approved",
    applied: true,
    totalBefore: euros(13_000),
    totalAfter: euros(26_998),
    difference: euros(13_998),
  });
});

test("reads a removed item without a price as zero", async () => {
  const job = await createTestApprovalJob(memory.database);
  await memory.database.deleteFrom("item_price").where("item_id", "=", job.itemIds[1]).execute();
  const { changeOrderId } = await createChangeOrder(memory.database, {
    jobId: job.jobId,
    removeItemIds: [job.itemIds[1]],
  });
  expect(await readChangeOrder(memory.database, changeOrderId, options)).toMatchObject({
    removedItems: [{ unitAmount: euros(0), lineAmount: euros(0) }],
    totalBefore: euros(10_000),
    difference: euros(0),
  });
});

test("answers null for a missing change order", async () => {
  expect(await readChangeOrder(memory.database, randomUUID(), options)).toBeNull();
});
