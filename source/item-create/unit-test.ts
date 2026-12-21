import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { cancelItem } from "@sharadox/work-web-library/item-cancel";
import { LABEL_ALPHABET, createItem, createLabelCode } from "@sharadox/work-web-library/item-create";
import { normalizeLabelCode, readItemByLabel } from "@sharadox/work-web-library/item-label-read";
import { listItems } from "@sharadox/work-web-library/item-list";
import { resetItemPrice } from "@sharadox/work-web-library/item-price-reset";
import { setItemPrice } from "@sharadox/work-web-library/item-price-set";
import { readItem } from "@sharadox/work-web-library/item-read";
import { updateItem } from "@sharadox/work-web-library/item-update";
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

const createJobId = async () =>
  (await createJob(memory.database, { clientPartyId: crypto.randomUUID(), title: "Curtains" }, options)).jobId;
const read = async (itemId: string) => (await readItem(memory.database, itemId, "EUR"))!;

test("creates items after each other, priced from their type, with a label, and reads them", async () => {
  const jobId = await createJobId();
  const curtain = await createItem(memory.database, {
    jobId,
    itemType: "Curtain",
    description: " Left window ",
    quantity: 2.4,
  });
  expect(curtain.labelCode).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);
  const service = await createItem(memory.database, {
    jobId,
    itemType: "service",
    description: "Fitting",
    quantity: 1,
  });
  expect(await read(curtain.itemId)).toEqual({
    id: curtain.itemId,
    jobId,
    itemType: "curtain",
    position: 0,
    description: "Left window",
    quantity: 2.4,
    unit: "meter",
    unitPrice: { amount: 12_000, currency: "EUR" },
    taxRate: { identifier: "standard-23", basisPoints: 2300 },
    priceManual: false,
    canceled: false,
    pendingChange: false,
    labelCode: curtain.labelCode,
    discounts: [],
  });
  expect(await read(service.itemId)).toMatchObject({ position: 1, unit: "unit", unitPrice: null, taxRate: null });
  expect((await listItems(memory.database, jobId, "EUR")).map(({ id }) => id)).toEqual([
    curtain.itemId,
    service.itemId,
  ]);
  expect(await readItem(memory.database, crypto.randomUUID(), "EUR")).toBeNull();
  expect((await readItemByLabel(memory.database, curtain.labelCode.toLowerCase(), "EUR"))!.id).toBe(curtain.itemId);
  expect(await readItemByLabel(memory.database, "not a label code", "EUR")).toBeNull();
  expect(await readItemByLabel(memory.database, "00000000", "EUR")).toBeNull();
  expect((await readJob(memory.database, jobId, options))!.counts.items).toBe(2);
});

test("draws a label code again when it is taken", async () => {
  const jobId = await createJobId();
  const { labelCode } = await createItem(memory.database, {
    jobId,
    itemType: "service",
    description: "A",
    quantity: 1,
  });
  const taken = Uint8Array.from(labelCode, (character) => LABEL_ALPHABET.indexOf(character));
  const random = vi.spyOn(crypto, "getRandomValues");
  random.mockImplementationOnce((array) => {
    (array as Uint8Array).set(taken);
    return array;
  });
  const again = await createItem(memory.database, { jobId, itemType: "service", description: "B", quantity: 1 });
  expect(random).toHaveBeenCalledTimes(2);
  expect(again.labelCode).not.toBe(labelCode);
  random.mockRestore();
});

test("writes label codes as Crockford reads them", () => {
  expect(normalizeLabelCode("7k3q-d9xa")).toBe("7K3QD9XA");
  expect(normalizeLabelCode("oil0 1l1i")).toBe("01101111");
  expect(normalizeLabelCode("UUUUUUUU")).toBeNull();
  expect(createLabelCode()).toHaveLength(8);
});

test("changes, prices by hand, resets and cancels an item", async () => {
  const jobId = await createJobId();
  const { itemId } = await createItem(memory.database, { jobId, itemType: "curtain", description: "A", quantity: 1 });
  await updateItem(memory.database, { itemId, description: "Bedroom", quantity: 3.125 });
  await updateItem(memory.database, { itemId });
  await setItemPrice(memory.database, { itemId, unitAmount: 9_500 });
  expect(await read(itemId)).toMatchObject({
    description: "Bedroom",
    quantity: 3.125,
    unitPrice: { amount: 9_500 },
    taxRate: { identifier: "standard-23" },
    priceManual: true,
  });
  await setItemPrice(memory.database, { itemId, unitAmount: 9_000 });
  expect((await read(itemId)).unitPrice).toEqual({ amount: 9_000, currency: "EUR" });
  await resetItemPrice(memory.database, itemId);
  expect(await read(itemId)).toMatchObject({ unitPrice: { amount: 12_000 }, priceManual: false });

  // A type without a base price: a price typed by hand goes with the reset.
  const { itemId: service } = await createItem(memory.database, {
    jobId,
    itemType: "service",
    description: "A",
    quantity: 1,
  });
  await setItemPrice(memory.database, { itemId: service, unitAmount: 4_000 });
  expect(await read(service)).toMatchObject({ unitPrice: { amount: 4_000 }, taxRate: { identifier: "reduced-6" } });
  await resetItemPrice(memory.database, service);
  expect(await read(service)).toMatchObject({ unitPrice: null, taxRate: null, priceManual: false });

  await cancelItem(memory.database, itemId);
  expect((await read(itemId)).canceled).toBe(true);
  expect((await readJob(memory.database, jobId, options))!.counts.items).toBe(1);
  await expect(cancelItem(memory.database, itemId)).rejects.toMatchObject({ reason: "item-canceled" });
  await expect(updateItem(memory.database, { itemId, quantity: 1 })).rejects.toMatchObject({ reason: "item-canceled" });
});

test("refuses what can't be made or changed", async () => {
  const jobId = await createJobId();
  const create = (input: Partial<Parameters<typeof createItem>[1]>) =>
    createItem(memory.database, { jobId, itemType: "curtain", description: "A", quantity: 1, ...input });
  await expect(create({ itemType: "sofa" })).rejects.toMatchObject({ reason: "item-type-unknown" });
  await expect(create({ description: "" })).rejects.toMatchObject({ reason: "description-invalid" });
  await expect(create({ quantity: 0 })).rejects.toMatchObject({ reason: "quantity-invalid" });
  await expect(create({ jobId: crypto.randomUUID() })).rejects.toMatchObject({ reason: "job-missing" });
  const { itemId } = await create({});
  await expect(updateItem(memory.database, { itemId, description: " " })).rejects.toMatchObject({
    reason: "description-invalid",
  });
  await expect(updateItem(memory.database, { itemId, quantity: -1 })).rejects.toMatchObject({
    reason: "quantity-invalid",
  });
  await expect(setItemPrice(memory.database, { itemId, unitAmount: -1 })).rejects.toMatchObject({
    reason: "price-invalid",
  });
  await expect(setItemPrice(memory.database, { itemId: crypto.randomUUID(), unitAmount: 1 })).rejects.toMatchObject({
    reason: "item-missing",
  });

  // Once the quotation is accepted, a change order changes the items; one it adds may change until approved.
  await addTestQuotation(memory.database, jobId, ["sent", "accepted"]);
  await expect(cancelItem(memory.database, itemId)).rejects.toMatchObject({ reason: "item-accepted" });
  await expect(resetItemPrice(memory.database, itemId)).rejects.toMatchObject({ reason: "item-accepted" });
  const { itemId: added } = await create({});
  const { id: changeOrderId } = await memory.database
    .insertInto("change_order")
    .values({ job_id: jobId, number: 1 })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("item_pending_change")
    .values({ item_id: added, change_order_id: changeOrderId })
    .execute();
  await updateItem(memory.database, { itemId: added, quantity: 2 });
  expect(await read(added)).toMatchObject({ quantity: 2, pendingChange: true });

  await memory.database.insertInto("job_canceled").values({ job_id: jobId, reason_text: "Gone." }).execute();
  await expect(create({})).rejects.toMatchObject({ reason: "job-canceled" });
  await expect(updateItem(memory.database, { itemId: added, quantity: 1 })).rejects.toMatchObject({
    reason: "job-canceled",
  });
});
