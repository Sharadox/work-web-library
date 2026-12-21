import { afterAll, beforeAll, expect, test } from "vitest";
import { createDiscount } from "@sharadox/work-web-library/discount-create";
import { deleteDiscount } from "@sharadox/work-web-library/discount-delete";
import { updateDiscount } from "@sharadox/work-web-library/discount-update";
import { cancelItem } from "@sharadox/work-web-library/item-cancel";
import { createItem } from "@sharadox/work-web-library/item-create";
import { readItem } from "@sharadox/work-web-library/item-read";
import { createJob } from "@sharadox/work-web-library/job-create";
import { readJob } from "@sharadox/work-web-library/job-read";
import { addTestQuotation } from "@sharadox/work-web-library/test-job-fixture";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import { EXAMPLE_WORK_CONFIGURATION } from "@sharadox/work-web-library/work-configuration-example";
import { writeWorkConfiguration } from "@sharadox/work-web-library/work-configuration-write";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-01-04T10:00:00Z") };
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  await writeWorkConfiguration(memory.database, EXAMPLE_WORK_CONFIGURATION, {
    roleIds: { workshop: await memory.createRole(), installer: await memory.createRole() },
  });
});
afterAll(() => memory.close());

const setUp = async () => {
  const { jobId } = await createJob(
    memory.database,
    { clientPartyId: crypto.randomUUID(), title: "Curtains" },
    options,
  );
  const { itemId } = await createItem(memory.database, { jobId, itemType: "curtain", description: "A", quantity: 1 });
  return { jobId, itemId };
};
const jobDiscounts = async (jobId: string) => (await readJob(memory.database, jobId, options))!.discounts;
const itemDiscounts = async (itemId: string) => (await readItem(memory.database, itemId, "EUR"))!.discounts;

test("creates discounts on an item and on the job, changes their kind and value, and deletes them", async () => {
  const { jobId, itemId } = await setUp();
  const onItem = await createDiscount(memory.database, { itemId, description: " Display Model ", basisPoints: 1000 });
  const second = await createDiscount(memory.database, { itemId, description: "Rounding", amount: 50 });
  const onJob = await createDiscount(memory.database, { jobId, description: "Returning Client", amount: 2_000 });
  expect(await itemDiscounts(itemId)).toEqual([
    { id: onItem, description: "Display Model", basisPoints: 1000, amount: null },
    { id: second, description: "Rounding", basisPoints: null, amount: { amount: 50, currency: "EUR" } },
  ]);
  expect(await jobDiscounts(jobId)).toEqual([
    { id: onJob, description: "Returning Client", basisPoints: null, amount: { amount: 2_000, currency: "EUR" } },
  ]);
  await updateDiscount(memory.database, { discountId: onItem, amount: 300 });
  await updateDiscount(memory.database, { discountId: onJob, description: "Friend", basisPoints: 500 });
  await updateDiscount(memory.database, { discountId: onJob, basisPoints: 750 });
  await updateDiscount(memory.database, { discountId: second });
  expect((await itemDiscounts(itemId))[0]).toMatchObject({ basisPoints: null, amount: { amount: 300 } });
  expect(await jobDiscounts(jobId)).toEqual([{ id: onJob, description: "Friend", basisPoints: 750, amount: null }]);
  await deleteDiscount(memory.database, onJob);
  expect(await jobDiscounts(jobId)).toEqual([]);
  await expect(deleteDiscount(memory.database, onJob)).rejects.toMatchObject({ reason: "discount-missing" });
});

test("refuses a discount without exactly one target and one value in range", async () => {
  const { jobId, itemId } = await setUp();
  const refuse = (input: object, reason: string) =>
    expect(createDiscount(memory.database, input as Parameters<typeof createDiscount>[1])).rejects.toMatchObject({
      reason,
    });
  await refuse({ description: "A", basisPoints: 1 }, "discount-invalid");
  await refuse({ itemId, jobId, description: "A", basisPoints: 1 }, "discount-invalid");
  await refuse({ itemId, description: "A" }, "discount-invalid");
  await refuse({ itemId, description: "A", basisPoints: 1, amount: 1 }, "discount-invalid");
  await refuse({ itemId, description: "A", basisPoints: 0 }, "discount-invalid");
  await refuse({ itemId, description: "A", basisPoints: 10_001 }, "discount-invalid");
  await refuse({ itemId, description: "A", basisPoints: 2.5 }, "discount-invalid");
  await refuse({ itemId, description: "A", amount: 0 }, "discount-invalid");
  await refuse({ itemId, description: " ", amount: 1 }, "description-invalid");
  await refuse({ itemId: crypto.randomUUID(), description: "A", amount: 1 }, "item-missing");
  await refuse({ jobId: crypto.randomUUID(), description: "A", amount: 1 }, "job-missing");
  const discountId = await createDiscount(memory.database, { jobId, description: "A", amount: 1 });
  await expect(updateDiscount(memory.database, { discountId, description: "" })).rejects.toMatchObject({
    reason: "description-invalid",
  });
  await expect(updateDiscount(memory.database, { discountId, amount: 1, basisPoints: 1 })).rejects.toMatchObject({
    reason: "discount-invalid",
  });
  await expect(updateDiscount(memory.database, { discountId: crypto.randomUUID(), amount: 1 })).rejects.toMatchObject({
    reason: "discount-missing",
  });
});

test("refuses discounts on a canceled item or an accepted job", async () => {
  const { jobId, itemId } = await setUp();
  const onItem = await createDiscount(memory.database, { itemId, description: "A", amount: 1 });
  const onJob = await createDiscount(memory.database, { jobId, description: "A", amount: 1 });
  await cancelItem(memory.database, itemId);
  await expect(updateDiscount(memory.database, { discountId: onItem, amount: 2 })).rejects.toMatchObject({
    reason: "item-canceled",
  });
  await addTestQuotation(memory.database, jobId, ["sent", "accepted"]);
  await expect(createDiscount(memory.database, { jobId, description: "A", amount: 1 })).rejects.toMatchObject({
    reason: "job-accepted",
  });
  await expect(deleteDiscount(memory.database, onJob)).rejects.toMatchObject({ reason: "job-accepted" });
});
