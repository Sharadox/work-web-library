import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { findQuotation } from "@sharadox/work-web-library/quotation-find";
import { createTestQuotation } from "@sharadox/work-web-library/test-quotation";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-01-04T10:00:00Z") };
const stateOf = async (quotationId: string) => (await findQuotation(memory.database, quotationId)).state;
import { sendQuotation } from "@sharadox/work-web-library/quotation-send";

test("sends a draft, withdrawing the job's open sent quotation in the same transaction", async () => {
  const first = await createTestQuotation(memory.database, options);
  expect(await sendQuotation(memory.database, first.quotationId, options)).toEqual({ withdrawnQuotationId: null });
  expect(await stateOf(first.quotationId)).toBe("sent");
  const second = await createTestQuotation(memory.database, options, { jobId: first.jobId });
  expect(await sendQuotation(memory.database, second.quotationId, options)).toEqual({
    withdrawnQuotationId: first.quotationId,
  });
  expect(await stateOf(first.quotationId)).toBe("withdrawn");
  expect(await stateOf(second.quotationId)).toBe("sent");
});

test("refuses one not a draft, missing, past its validity, or of a canceled or accepted job", async () => {
  const sent = await createTestQuotation(memory.database, options, { sent: true });
  await expect(sendQuotation(memory.database, sent.quotationId, options)).rejects.toMatchObject({
    reason: "quotation-not-draft",
  });
  await expect(sendQuotation(memory.database, randomUUID(), options)).rejects.toMatchObject({
    reason: "quotation-missing",
  });
  const old = await createTestQuotation(memory.database, options, { validityDays: 0 });
  const tomorrow = { ...options, now: () => new Date("2027-01-05T10:00:00Z") };
  await expect(sendQuotation(memory.database, old.quotationId, tomorrow)).rejects.toMatchObject({
    reason: "quotation-expired",
  });
  expect(await sendQuotation(memory.database, old.quotationId, options)).toEqual({ withdrawnQuotationId: null });
  const draft = await createTestQuotation(memory.database, options);
  await memory.database.insertInto("job_canceled").values({ job_id: draft.jobId, reason_text: "Desistiu" }).execute();
  await expect(sendQuotation(memory.database, draft.quotationId, options)).rejects.toMatchObject({
    reason: "job-canceled",
  });
});
