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
import { expireQuotations } from "@sharadox/work-web-library/quotation-expire";
import { extendQuotation } from "@sharadox/work-web-library/quotation-extend";

const nextWeek = { ...options, now: () => new Date("2027-01-11T10:00:00Z") };

test("extends an expired quotation: sent again, valid until the new day", async () => {
  const { quotationId } = await createTestQuotation(memory.database, options, { validityDays: 1, sent: true });
  await expireQuotations(memory.database, nextWeek);
  expect(await stateOf(quotationId)).toBe("expired");
  await extendQuotation(memory.database, { quotationId, validUntil: "2027-01-11" }, nextWeek);
  expect(await findQuotation(memory.database, quotationId)).toMatchObject({ state: "sent", validUntil: "2027-01-11" });
});

test("refuses one not expired, a day not ahead or not a day, a job with another open or accepted one", async () => {
  const sent = await createTestQuotation(memory.database, options, { validityDays: 1, sent: true });
  const refuse = (validUntil: string, reason: string, quotationId = sent.quotationId) =>
    expect(extendQuotation(memory.database, { quotationId, validUntil }, nextWeek)).rejects.toMatchObject({ reason });
  await refuse("2027-02-01", "quotation-not-expired");
  await refuse("2027-02-01", "quotation-missing", randomUUID());
  await expireQuotations(memory.database, nextWeek);
  await refuse("2027-01-10", "valid-until-invalid");
  await refuse("2027-02-30", "valid-until-invalid");
  await refuse("someday", "valid-until-invalid");
  await refuse("2027-13-45", "valid-until-invalid");
  const replacement = await createTestQuotation(memory.database, nextWeek, { jobId: sent.jobId, sent: true });
  await expect(
    extendQuotation(memory.database, { quotationId: sent.quotationId, validUntil: "2027-02-01" }, nextWeek),
  ).rejects.toMatchObject({ reason: "quotation-open-exists", detail: { databaseErrorCode: "23514" } });
  expect(await stateOf(sent.quotationId)).toBe("expired");
  await memory.database
    .insertInto("quotation_accepted")
    .values({
      quotation_id: replacement.quotationId,
      typed_name: "Ana",
      ip_address: "192.0.2.1",
      user_agent: "Test",
      terms_sha_256: "a".repeat(64),
      pdf_sha_256: "b".repeat(64),
    })
    .execute();
  await refuse("2027-02-01", "job-accepted");
});
