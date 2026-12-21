import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { findQuotation } from "@sharadox/work-web-library/quotation-find";
import { createTestQuotationJob } from "@sharadox/work-web-library/test-quotation-job";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("finds a quotation with its state, locked or not, and refuses one that isn't there", async () => {
  const { jobId } = await createTestQuotationJob(memory.database, { items: [] });
  const { id } = await memory.database
    .insertInto("quotation")
    .values({
      job_id: jobId,
      version: 1,
      number: "Q-1",
      valid_until: "2027-02-03",
      net_amount: 0,
      tax_amount: 0,
      total_amount: 0,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const found = { id, jobId, version: 1, number: "Q-1", validUntil: "2027-02-03", state: "draft" };
  expect(await findQuotation(memory.database, id)).toEqual(found);
  await memory.database.insertInto("quotation_sent").values({ quotation_id: id }).execute();
  expect(await findQuotation(memory.database, id, { lock: true })).toEqual({ ...found, state: "sent" });
  await expect(findQuotation(memory.database, randomUUID())).rejects.toMatchObject({ reason: "quotation-missing" });
});
