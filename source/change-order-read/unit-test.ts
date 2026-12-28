import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { approveApproval } from "@sharadox/work-web-library/approval-approve";
import { createChangeOrder } from "@sharadox/work-web-library/change-order-create";
import { readChangeOrder } from "@sharadox/work-web-library/change-order-read";
import { sendChangeOrder } from "@sharadox/work-web-library/change-order-send";
import { calculateJobTotals } from "@sharadox/work-web-library/job-total-calculate";
import { addTestDiscount } from "@sharadox/work-web-library/test-job-fixture";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const euros = (amount: number) => createMoney(amount, "EUR");
const options = EXAMPLE_WORK_OPTIONS;

test("reads a change order's lines and the job's exact totals before and after, applied or not", async () => {
  const job = await createTestApprovalJob(memory.database);
  await addTestDiscount(memory.database, { description: "Friend", basisPoints: 1000 }, { job_id: job.jobId });
  const before = await calculateJobTotals(memory.database, job.jobId, options);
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
    totalBefore: euros(11_700),
  });
  expect(read?.totalBefore).toEqual(before.total);
  // Reading changes nothing: the job's totals are what they were.
  expect(await calculateJobTotals(memory.database, job.jobId, options)).toEqual(before);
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
  await approveApproval(
    memory.database,
    {
      approvalId,
      accountId,
      person: { name: "Ana", identifier: "ana", email: "ana@example.com" },
      ipAddress: "192.0.2.1",
      userAgent: "Test",
    },
    options,
  );
  const after = await calculateJobTotals(memory.database, job.jobId, options);
  expect(read?.totalAfter).toEqual(after.total);
  expect(read?.difference).toEqual(euros(after.total.amount - before.total.amount));
  // Once applied, the totals are those kept when it was applied, whatever the job does later.
  await addTestDiscount(memory.database, { description: "Late", amount: 500 }, { job_id: job.jobId });
  expect(await readChangeOrder(memory.database, changeOrderId, options)).toMatchObject({
    state: "approved",
    applied: true,
    totalBefore: before.total,
    totalAfter: after.total,
    difference: read?.difference,
  });
});

test("reads a removed item without a price as zero, and no total while the job has an unpriced item", async () => {
  const job = await createTestApprovalJob(memory.database);
  await memory.database.deleteFrom("item_price").where("item_id", "=", job.itemIds[1]).execute();
  const { changeOrderId } = await createChangeOrder(memory.database, {
    jobId: job.jobId,
    removeItemIds: [job.itemIds[1]],
  });
  expect(await readChangeOrder(memory.database, changeOrderId, options)).toMatchObject({
    removedItems: [{ unitAmount: euros(0), lineAmount: euros(0) }],
    totalBefore: null,
    totalAfter: euros(10_000),
    difference: null,
  });
  await sendChangeOrder(memory.database, changeOrderId);
  const { approvalId } = (await readChangeOrder(memory.database, changeOrderId, options))!;
  await approveApproval(
    memory.database,
    {
      approvalId,
      accountId: await memory.createAccount(),
      person: { name: "Ana", identifier: "ana", email: "ana@example.com" },
      ipAddress: "192.0.2.1",
      userAgent: "Test",
    },
    options,
  );
  // Applied, it keeps only the total it could calculate.
  expect(await readChangeOrder(memory.database, changeOrderId, options)).toMatchObject({
    applied: true,
    totalBefore: null,
    totalAfter: euros(10_000),
    difference: null,
  });
});

test("answers null for a missing change order", async () => {
  expect(await readChangeOrder(memory.database, randomUUID(), options)).toBeNull();
});
