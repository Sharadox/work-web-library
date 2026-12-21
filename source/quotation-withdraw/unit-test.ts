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
import { withdrawQuotation } from "@sharadox/work-web-library/quotation-withdraw";

test("withdraws a draft or a sent quotation, never one already ended", async () => {
  const draft = await createTestQuotation(memory.database, options);
  await withdrawQuotation(memory.database, draft.quotationId);
  expect(await stateOf(draft.quotationId)).toBe("withdrawn");
  const sent = await createTestQuotation(memory.database, options, { sent: true });
  await withdrawQuotation(memory.database, sent.quotationId);
  expect(await stateOf(sent.quotationId)).toBe("withdrawn");
  await expect(withdrawQuotation(memory.database, sent.quotationId)).rejects.toMatchObject({
    reason: "quotation-not-open",
  });
  await expect(withdrawQuotation(memory.database, randomUUID())).rejects.toMatchObject({
    reason: "quotation-missing",
  });
});
