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
import { recordQuotationView } from "@sharadox/work-web-library/quotation-view-record";

test("records each time the client opens a sent quotation, never a draft", async () => {
  const sent = await createTestQuotation(memory.database, options, { sent: true });
  const ipHash = "d".repeat(64);
  await recordQuotationView(memory.database, { quotationId: sent.quotationId, ipHash });
  await recordQuotationView(memory.database, { quotationId: sent.quotationId, ipHash });
  const views = await memory.database
    .selectFrom("quotation_viewed")
    .select("ip_hash")
    .where("quotation_id", "=", sent.quotationId)
    .execute();
  expect(views).toEqual([{ ip_hash: ipHash }, { ip_hash: ipHash }]);
  await expect(
    recordQuotationView(memory.database, { quotationId: sent.quotationId, ipHash: "plain" }),
  ).rejects.toMatchObject({ reason: "ip-hash-invalid" });
  const draft = await createTestQuotation(memory.database, options);
  await expect(recordQuotationView(memory.database, { quotationId: draft.quotationId, ipHash })).rejects.toMatchObject({
    reason: "quotation-not-sent",
  });
  await expect(recordQuotationView(memory.database, { quotationId: randomUUID(), ipHash })).rejects.toMatchObject({
    reason: "quotation-missing",
  });
  expect(await stateOf(sent.quotationId)).toBe("sent");
});
