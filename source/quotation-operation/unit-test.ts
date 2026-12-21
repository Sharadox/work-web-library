import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createQuotationOperations } from "@sharadox/work-web-library/quotation-operation";
import { expireQuotations } from "@sharadox/work-web-library/quotation-expire";
import { createOperationContext } from "@sharadox/work-web-library/operation-context";
import { createTestQuotationJob } from "@sharadox/work-web-library/test-quotation-job";
import { createTestTermsVersion } from "@sharadox/work-web-library/test-terms-version";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";
import type { WorkOperation } from "@sharadox/work-web-library/work-operation/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

let now = new Date("2027-01-04T10:00:00Z");
const accepted: unknown[] = [];
const operations = createQuotationOperations({
  ...EXAMPLE_WORK_OPTIONS,
  now: () => now,
  onAccepted: (_transaction, event) => {
    accepted.push(event);
    return Promise.resolve();
  },
});

/** Calls an operation as an API would: the JSON body parsed by its input, the answer checked by its output. */
async function call(name: keyof typeof operations, body: unknown, context = createOperationContext()) {
  const operation = operations[name] as unknown as WorkOperation;
  const answer = await operation.run(memory.database, operation.input.parse(body), context);
  return operation.output.parse(answer);
}

test("declares every operation once, named after its key, with its way and words", () => {
  expect(Object.fromEntries(Object.entries(operations).map(([key, operation]) => [key, operation.way]))).toEqual({
    "job-total-read": "read",
    "quotation-list": "read",
    "quotation-read": "read",
    "quotation-freeze": "create",
    "quotation-file-attach": "write",
    "quotation-send": "write",
    "quotation-withdraw": "write",
    "quotation-extend": "write",
    "quotation-accept": "write",
    "quotation-decline": "write",
    "quotation-view-record": "read",
  });
  for (const [key, operation] of Object.entries(operations)) {
    expect(operation.name).toBe(key);
    expect(operation.description.length).toBeGreaterThan(20);
  }
});

test("runs every operation as an agent would", async () => {
  const { jobId, clientPartyId } = await createTestQuotationJob(memory.database, {
    items: [
      { description: "Sofá", quantity: 1, unitAmount: 85000, discounts: [{ description: "Amigo", amount: 1000 }] },
    ],
    discounts: [{ description: "Campanha", basisPoints: 500 }],
  });
  const totals = (await call("job-total-read", { jobId })) as { total: { amount: number } };
  expect(totals.total.amount).toBe(79800);
  const { termsVersionId } = await createTestTermsVersion(memory.database);
  const frozen = (await call("quotation-freeze", { jobId, validityDays: 1, termsVersionId })) as {
    quotationId: string;
  };
  const { quotationId } = frozen;
  expect(await call("quotation-file-attach", { quotationId, fileId: randomUUID(), sha256: "c".repeat(64) })).toBeNull();
  expect(await call("quotation-send", { quotationId })).toEqual({ withdrawnQuotationId: null });
  expect(await call("quotation-view-record", { quotationId, ipHash: "d".repeat(64) })).toBeNull();
  now = new Date("2027-01-10T10:00:00Z");
  await expireQuotations(memory.database, { timeZone: "Europe/Lisbon", now: () => now });
  expect(await call("quotation-extend", { quotationId, validUntil: "2027-01-20" })).toBeNull();
  const accountId = await memory.createAccount();
  // Who accepts comes from the trusted context, never from the body: a body naming someone else changes nothing.
  const body = { quotationId, typedName: "Ana", earlyStart: true, accountId: randomUUID(), ipAddress: "203.0.113.9" };
  await expect(call("quotation-accept", body)).rejects.toMatchObject({ reason: "caller-missing" });
  const caller = createOperationContext({
    accountId,
    person: { name: "Ana", identifier: "ana", email: "ana@example.com" },
    ipAddress: "192.0.2.1",
    userAgent: "Firefox",
  });
  expect(await call("quotation-accept", body, caller)).toEqual({ quotationId, jobId, taskIds: [] });
  expect(accepted).toEqual([{ quotationId, jobId, taskIds: [] }]);
  const read = (await call("quotation-read", { quotationId })) as { state: string; viewedCount: number };
  expect(read).toMatchObject({
    state: "accepted",
    viewedCount: 1,
    acceptance: { accountId, ipAddress: "192.0.2.1", userAgent: "Firefox" },
  });
  await expect(call("quotation-read", { quotationId: randomUUID() })).rejects.toMatchObject({
    reason: "quotation-missing",
  });
  const list = (await call("quotation-list", { clientPartyId, limit: 10 })) as { items: unknown[] };
  expect(list.items).toHaveLength(1);

  const other = await createTestQuotationJob(memory.database, {
    items: [{ description: "Cadeira", quantity: 2, unitAmount: 100 }],
  });
  const second = (await call("quotation-freeze", { jobId: other.jobId, validityDays: 30 })) as { quotationId: string };
  expect(await call("quotation-send", { quotationId: second.quotationId })).toEqual({ withdrawnQuotationId: null });
  expect(await call("quotation-decline", { quotationId: second.quotationId, reasonText: "Caro" })).toBeNull();
  const third = (await call("quotation-freeze", { jobId: other.jobId, validityDays: 30 })) as { quotationId: string };
  expect(await call("quotation-withdraw", { quotationId: third.quotationId })).toBeNull();
  expect(await call("quotation-list", { jobId: other.jobId })).toMatchObject({
    items: [{ state: "withdrawn" }, { state: "declined" }],
    nextCursor: null,
  });
});
