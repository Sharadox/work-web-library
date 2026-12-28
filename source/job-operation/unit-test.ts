import { createOperationContext } from "@sharadox/work-web-library/operation-context";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createJobOperations } from "@sharadox/work-web-library/job-operation";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import { EXAMPLE_WORK_CONFIGURATION } from "@sharadox/work-web-library/work-configuration-example";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";
import type { WorkOperation } from "@sharadox/work-web-library/work-operation/type";

let memory: TestWorkDatabase;
let operations: ReturnType<typeof createJobOperations>;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  operations = createJobOperations({
    ...EXAMPLE_WORK_OPTIONS,
    now: () => new Date("2027-01-04T10:00:00Z"),
    roleIds: { workshop: await memory.createRole(), installer: await memory.createRole() },
  });
});
afterAll(() => memory.close());

/** Calls an operation as an API would: the JSON body parsed by its input, the answer checked by its output. */
async function call(name: keyof typeof operations, body: unknown) {
  const operation = operations[name] as unknown as WorkOperation;
  const answer = await operation.run(memory.database, operation.input.parse(body), createOperationContext());
  return operation.output.parse(answer) as Record<string, unknown> | null;
}

test("declares every operation once, named after its key, with its way and words", () => {
  expect(Object.keys(operations)).toEqual([
    "job-list",
    "job-read",
    "job-create",
    "job-update",
    "job-cancel",
    "job-delete",
    "job-priority-set",
    "job-start-set",
    "job-deadline-set",
    "job-estimate-set",
    "job-note-add",
    "job-note-delete",
    "item-list",
    "item-read",
    "item-create",
    "item-update",
    "item-price-set",
    "item-price-reset",
    "item-cancel",
    "item-label-read",
    "discount-create",
    "discount-update",
    "discount-delete",
    "configuration-read",
    "configuration-update",
  ]);
  for (const [key, operation] of Object.entries(operations)) {
    expect(operation.name).toBe(key);
    expect(["create", "read", "write", "delete"]).toContain(operation.way);
    expect(operation.description.length).toBeGreaterThan(10);
  }
  expect(operations["job-create"].way).toBe("create");
  expect(operations["job-delete"].way).toBe("delete");
  expect(operations["configuration-read"].way).toBe("read");
});

test("runs every operation as an agent would", async () => {
  expect(await call("configuration-update", EXAMPLE_WORK_CONFIGURATION)).toEqual({ kept: [] });
  expect(
    await call("configuration-update", {
      taxRates: [...EXAMPLE_WORK_CONFIGURATION.taxRates, { identifier: "zero", basisPoints: 0 }],
    }),
  ).toEqual({ kept: [] });
  const configuration = (await call("configuration-read", {}))!;
  expect(configuration.taxRates).toHaveLength(3);
  expect(configuration.itemTypes).toHaveLength(2);

  const clientPartyId = crypto.randomUUID();
  const { jobId } = (await call("job-create", { clientPartyId, title: "Curtains", priority: 1 })) as { jobId: string };
  expect(await call("job-update", { jobId, title: "Living Room" })).toBeNull();
  expect(await call("job-priority-set", { jobId, priority: 3 })).toBeNull();
  expect(await call("job-start-set", { jobId, startOn: "2027-02-01" })).toBeNull();
  expect(await call("job-deadline-set", { jobId, deadlineOn: "2027-03-01" })).toBeNull();
  expect(await call("job-estimate-set", { jobId, finishOn: "2027-02-20" })).toBeNull();
  const { noteId } = (await call("job-note-add", { jobId, text: "Ring twice." })) as { noteId: string };
  expect(await call("job-note-delete", { jobId, noteId })).toBeNull();
  expect(await call("job-read", { jobId })).toMatchObject({
    title: "Living Room",
    priority: 3,
    startOn: "2027-02-01",
    deadlineOn: "2027-03-01",
    finishEstimateOn: "2027-02-20",
    state: "draft",
  });
  expect(((await call("job-list", { search: "living" }))!.items as unknown[]).length).toBe(1);

  const { itemId, labelCode } = (await call("item-create", {
    jobId,
    itemType: "curtain",
    description: "Left window",
    quantity: 2,
  })) as { itemId: string; labelCode: string };
  expect(await call("item-update", { itemId, quantity: 3 })).toBeNull();
  expect(await call("item-price-set", { itemId, unitAmount: 10_000 })).toBeNull();
  expect(await call("item-read", { itemId })).toMatchObject({ quantity: 3, unitPrice: { amount: 10_000 } });
  expect(await call("item-price-reset", { itemId })).toBeNull();
  expect(await call("item-label-read", { code: labelCode })).toMatchObject({
    id: itemId,
    unitPrice: { amount: 12_000 },
  });
  const { discountId } = (await call("discount-create", { itemId, description: "Display", basisPoints: 1000 })) as {
    discountId: string;
  };
  expect(await call("discount-update", { discountId, amount: 500 })).toBeNull();
  expect(((await call("item-list", { jobId }))!.items as { discounts: unknown[] }[])[0]!.discounts).toHaveLength(1);
  expect(await call("discount-delete", { discountId })).toBeNull();
  expect(await call("item-cancel", { itemId })).toBeNull();

  expect(await call("job-cancel", { jobId, reason: "Moved." })).toBeNull();
  const { jobId: draft } = (await call("job-create", { clientPartyId, title: "Draft" })) as { jobId: string };
  expect(await call("job-delete", { jobId: draft })).toBeNull();
});

test("answers what is missing as refusals", async () => {
  const missing = crypto.randomUUID();
  await expect(call("job-read", { jobId: missing })).rejects.toMatchObject({ reason: "job-missing" });
  await expect(call("item-read", { itemId: missing })).rejects.toMatchObject({ reason: "item-missing" });
  await expect(call("item-label-read", { code: "ZZZZZZZZ" })).rejects.toMatchObject({ reason: "item-missing" });
  await expect(call("configuration-update", { taxRates: [] })).rejects.toMatchObject({ reason: "tax-rate-unknown" });
});
