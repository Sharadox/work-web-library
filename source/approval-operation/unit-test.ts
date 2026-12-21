import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createApprovalOperations } from "@sharadox/work-web-library/approval-operation";
import { createOperationContext } from "@sharadox/work-web-library/operation-context";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";
import type { WorkOperation } from "@sharadox/work-web-library/work-operation/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const onApplied = vi.fn(async () => {});
const operations = createApprovalOperations({ ...EXAMPLE_WORK_OPTIONS, onApplied });

/** Calls an operation as an API would: the JSON body parsed by its input, the answer checked by its output. */
async function call(name: keyof typeof operations, body: unknown, context = createOperationContext()) {
  const operation = operations[name] as unknown as WorkOperation;
  const answer = await operation.run(memory.database, operation.input.parse(body), context);
  return operation.output.parse(answer);
}

test("declares every operation once, named after its key, with its way and words", () => {
  expect(Object.entries(operations).map(([key, { way }]) => [key, way])).toEqual([
    ["approval-list", "read"],
    ["approval-read", "read"],
    ["approval-create", "create"],
    ["approval-update", "write"],
    ["approval-send", "write"],
    ["approval-withdraw", "write"],
    ["approval-approve", "write"],
    ["approval-reject", "write"],
    ["change-order-create", "create"],
    ["change-order-read", "read"],
    ["change-order-update", "write"],
    ["change-order-send", "write"],
  ]);
  for (const [key, operation] of Object.entries(operations)) {
    expect(operation.name).toBe(key);
    expect(operation.description.length).toBeGreaterThan(10);
  }
  expect(() =>
    operations["approval-create"].input.parse({ jobId: crypto.randomUUID(), title: "X", kind: "change-order" }),
  ).toThrow();
});

test("runs every operation as an agent would", async () => {
  const job = await createTestApprovalJob(memory.database);
  const accountId = await memory.createAccount();
  const answer = createOperationContext({
    accountId,
    person: { name: "Ana", identifier: "ana", email: "ana@example.com" },
    ipAddress: "192.0.2.1",
    userAgent: "Test",
  });
  const { approvalId } = (await call("approval-create", {
    jobId: job.jobId,
    title: "Fabric",
    kind: "material",
    itemIds: [job.itemIds[0]],
  })) as { approvalId: string };
  expect(
    await call("approval-update", { approvalId, description: "Linen", blockedTaskIds: [job.taskIds[0]] }),
  ).toBeNull();
  expect(await call("approval-send", { approvalId })).toBeNull();
  // Who approves comes from the trusted context, never from the body.
  await expect(call("approval-approve", { approvalId, accountId, ipAddress: "203.0.113.9" })).rejects.toMatchObject({
    reason: "caller-missing",
  });
  expect(await call("approval-approve", { approvalId, accountId: crypto.randomUUID() }, answer)).toBeNull();
  expect(await call("approval-read", { approvalId })).toMatchObject({
    state: "approved",
    description: "Linen",
    approved: { accountId, ipAddress: "192.0.2.1", userAgent: "Test" },
  });
  const { approvalId: rejected } = (await call("approval-create", {
    jobId: job.jobId,
    title: "Sample",
    kind: "sample",
  })) as {
    approvalId: string;
  };
  await call("approval-send", { approvalId: rejected });
  expect(await call("approval-reject", { approvalId: rejected, comment: "Too dark" })).toBeNull();
  const { approvalId: withdrawn } = (await call("approval-create", {
    jobId: job.jobId,
    title: "Design",
    kind: "design",
  })) as {
    approvalId: string;
  };
  expect(await call("approval-withdraw", { approvalId: withdrawn })).toBeNull();
  expect(await call("approval-list", { jobId: job.jobId, state: "rejected" })).toMatchObject([{ id: rejected }]);

  const created = (await call("change-order-create", {
    jobId: job.jobId,
    addItems: [{ itemTypeId: job.itemTypeId, description: "Cushion 3", quantity: 1 }],
  })) as { changeOrderId: string; approvalId: string; number: number };
  expect(created.number).toBe(1);
  expect(
    await call("change-order-update", {
      changeOrderId: created.changeOrderId,
      title: "Third Cushion",
      priceChanges: [{ itemId: job.itemIds[0], unitAmount: 6000 }],
    }),
  ).toBeNull();
  expect(await call("change-order-send", { changeOrderId: created.changeOrderId })).toBeNull();
  await call("approval-approve", { approvalId: created.approvalId }, answer);
  expect(onApplied).toHaveBeenCalledOnce();
  expect(await call("change-order-read", { changeOrderId: created.changeOrderId })).toMatchObject({
    title: "Third Cushion",
    applied: true,
    difference: { amount: 12_000, currency: "EUR" },
  });
});

test("refuses what is missing", async () => {
  const missing = crypto.randomUUID();
  await expect(call("approval-read", { approvalId: missing })).rejects.toThrow("approval-missing");
  await expect(call("change-order-read", { changeOrderId: missing })).rejects.toThrow("change-order-missing");
});
