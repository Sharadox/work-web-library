import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { listQuotations } from "@sharadox/work-web-library/quotation-list";
import { createTestQuotation } from "@sharadox/work-web-library/test-quotation";
import { createTestQuotationJob } from "@sharadox/work-web-library/test-quotation-job";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-01-04T10:00:00Z") };

test("lists a job's or a client's quotations, newest first, a page at a time", async () => {
  const clientPartyId = randomUUID();
  const item = { description: "Sofá", quantity: 1, unitAmount: 1000 };
  const first = await createTestQuotationJob(memory.database, { items: [item], clientPartyId });
  const second = await createTestQuotationJob(memory.database, { items: [item], clientPartyId });
  const other = await createTestQuotationJob(memory.database, { items: [item] });
  const one = await createTestQuotation(memory.database, options, { jobId: first.jobId, sent: true });
  const two = await createTestQuotation(memory.database, options, { jobId: first.jobId });
  const three = await createTestQuotation(memory.database, options, { jobId: second.jobId });
  const four = await createTestQuotation(memory.database, options, { jobId: other.jobId });

  const byJob = await listQuotations(memory.database, { jobId: first.jobId }, options);
  expect(byJob.items.map((quotation) => quotation.id)).toEqual([two.quotationId, one.quotationId]);
  expect(byJob.items[1]).toEqual({
    id: one.quotationId,
    jobId: first.jobId,
    clientPartyId,
    version: 1,
    number: expect.any(String),
    validUntil: "2027-02-03",
    state: "sent",
    total: createMoney(1000, "EUR"),
    createdAt: expect.any(Date),
  });
  const page = await listQuotations(memory.database, { clientPartyId, limit: 2 }, options);
  expect(page.items.map((quotation) => quotation.id)).toEqual([three.quotationId, two.quotationId]);
  const next = await listQuotations(memory.database, { clientPartyId, limit: 2, cursor: page.nextCursor }, options);
  expect(next).toEqual({ items: [expect.objectContaining({ id: one.quotationId })], nextCursor: null });
  const every = await listQuotations(memory.database, {}, options);
  expect(every.items.map((quotation) => quotation.id)).toEqual([
    four.quotationId,
    three.quotationId,
    two.quotationId,
    one.quotationId,
  ]);
});
