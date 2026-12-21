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
import { declineQuotation } from "@sharadox/work-web-library/quotation-decline";

test("declines a sent quotation, with or without a reason", async () => {
  const plain = await createTestQuotation(memory.database, options, { sent: true });
  await declineQuotation(memory.database, { quotationId: plain.quotationId });
  expect(await stateOf(plain.quotationId)).toBe("declined");
  const reasoned = await createTestQuotation(memory.database, options, { sent: true });
  await declineQuotation(memory.database, { quotationId: reasoned.quotationId, reasonText: "  Caro demais " });
  const reason = await memory.database
    .selectFrom("quotation_declined_reason")
    .innerJoin("quotation_declined", "quotation_declined.id", "quotation_declined_reason.quotation_declined_id")
    .select("reason_text")
    .where("quotation_declined.quotation_id", "=", reasoned.quotationId)
    .executeTakeFirst();
  expect(reason).toEqual({ reason_text: "Caro demais" });
  const blank = await createTestQuotation(memory.database, options, { sent: true });
  await declineQuotation(memory.database, { quotationId: blank.quotationId, reasonText: "   " });
  expect(await stateOf(blank.quotationId)).toBe("declined");
});

test("refuses a draft, one already declined, a reason too long, and a missing one", async () => {
  const draft = await createTestQuotation(memory.database, options);
  await expect(declineQuotation(memory.database, { quotationId: draft.quotationId })).rejects.toMatchObject({
    reason: "quotation-not-sent",
  });
  const sent = await createTestQuotation(memory.database, options, { sent: true });
  await expect(
    declineQuotation(memory.database, { quotationId: sent.quotationId, reasonText: "x".repeat(2001) }),
  ).rejects.toMatchObject({ reason: "reason-invalid", detail: { databaseErrorCode: "23514" } });
  await declineQuotation(memory.database, { quotationId: sent.quotationId });
  await expect(declineQuotation(memory.database, { quotationId: sent.quotationId })).rejects.toMatchObject({
    reason: "quotation-not-sent",
  });
  await expect(declineQuotation(memory.database, { quotationId: randomUUID() })).rejects.toMatchObject({
    reason: "quotation-missing",
  });
});
