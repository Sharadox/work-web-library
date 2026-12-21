import { afterAll, beforeAll, expect, test } from "vitest";
import { checkQuotationJob } from "@sharadox/work-web-library/quotation-job-check";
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

test("refuses a canceled job, and an accepted one unless the accepted quotation is the one asked about", async () => {
  const open = await createTestQuotationJob(memory.database, { items: [] });
  await expect(checkQuotationJob(memory.database, open.jobId)).resolves.toBeUndefined();
  const canceled = await createTestQuotationJob(memory.database, { items: [], canceled: true });
  await expect(checkQuotationJob(memory.database, canceled.jobId)).rejects.toMatchObject({ reason: "job-canceled" });
  const { quotationId, jobId } = await createTestQuotation(memory.database, EXAMPLE_WORK_OPTIONS, { sent: true });
  await memory.database
    .insertInto("quotation_accepted")
    .values({
      quotation_id: quotationId,
      typed_name: "Ana",
      ip_address: "192.0.2.1",
      user_agent: "Test",
      terms_sha_256: "a".repeat(64),
      pdf_sha_256: "b".repeat(64),
    })
    .execute();
  await expect(checkQuotationJob(memory.database, jobId)).rejects.toMatchObject({
    reason: "job-accepted",
    detail: { jobId, quotationId },
  });
});
