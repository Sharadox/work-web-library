import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createChangeOrder } from "@sharadox/work-web-library/change-order-create";
import { readChangeOrder } from "@sharadox/work-web-library/change-order-read";
import { sendChangeOrder } from "@sharadox/work-web-library/change-order-send";
import { updateChangeOrder } from "@sharadox/work-web-library/change-order-update";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const options = EXAMPLE_WORK_OPTIONS;

test("rewrites a draft change order, keeping the lists left out", async () => {
  const job = await createTestApprovalJob(memory.database);
  const { changeOrderId } = await createChangeOrder(memory.database, {
    jobId: job.jobId,
    addItems: [
      { itemTypeId: job.itemTypeId, description: "Cushion 3", quantity: 1 },
      { itemTypeId: job.unpricedItemTypeId, description: "Piping", quantity: 2, unitAmount: 500 },
    ],
    removeItemIds: [job.itemIds[1]],
  });
  await updateChangeOrder(memory.database, {
    changeOrderId,
    title: "Cushions",
    priceChanges: [{ itemId: job.itemIds[0], unitAmount: 5500 }],
  });
  const kept = await readChangeOrder(memory.database, changeOrderId, options);
  expect(kept).toMatchObject({ title: "Cushions", state: "draft" });
  expect(
    kept?.addedItems.map(({ description, manual, unitAmount }) => [description, manual, unitAmount.amount]),
  ).toEqual([
    ["Cushion 3", false, 10_000],
    ["Piping", true, 500],
  ]);
  expect(kept?.removedItems.map(({ itemId }) => itemId)).toEqual([job.itemIds[1]]);
  expect(kept?.repricedItems.map(({ itemId }) => itemId)).toEqual([job.itemIds[0]]);
  await updateChangeOrder(memory.database, {
    changeOrderId,
    addItems: [{ itemTypeId: job.itemTypeId, description: "Cushion 4", quantity: 2 }],
    removeItemIds: [],
  });
  const rewritten = await readChangeOrder(memory.database, changeOrderId, options);
  expect(rewritten?.addedItems.map(({ description }) => description)).toEqual(["Cushion 4"]);
  expect(rewritten?.removedItems).toEqual([]);
  const items = await memory.database.selectFrom("item").select("id").where("job_id", "=", job.jobId).execute();
  expect(items).toHaveLength(3);
});

test("refuses a missing, sent, emptied or canceled one", async () => {
  const job = await createTestApprovalJob(memory.database);
  const { changeOrderId } = await createChangeOrder(memory.database, {
    jobId: job.jobId,
    removeItemIds: [job.itemIds[1]],
  });
  await expect(updateChangeOrder(memory.database, { changeOrderId: randomUUID(), removeItemIds: [] })).rejects.toThrow(
    "change-order-missing",
  );
  await expect(updateChangeOrder(memory.database, { changeOrderId, removeItemIds: [] })).rejects.toThrow(
    "change-order-empty",
  );
  await expect(updateChangeOrder(memory.database, { changeOrderId, title: "" })).rejects.toThrow(
    "approval-title-invalid",
  );
  await memory.database.insertInto("job_canceled").values({ job_id: job.jobId, reason_text: "Gone" }).execute();
  await expect(updateChangeOrder(memory.database, { changeOrderId, title: "Later" })).rejects.toThrow("job-canceled");
  await memory.database.deleteFrom("job_canceled").where("job_id", "=", job.jobId).execute();
  await sendChangeOrder(memory.database, changeOrderId);
  await expect(updateChangeOrder(memory.database, { changeOrderId, title: "Later" })).rejects.toThrow(
    "approval-not-draft",
  );
});
