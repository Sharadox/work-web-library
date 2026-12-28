import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { readJobTotal } from "@sharadox/work-web-library/job-total-read";
import { createTestQuotationJob } from "@sharadox/work-web-library/test-quotation-job";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("reads a job's total, null while an item has no price, and throws any other refusal", async () => {
  const priced = await createTestQuotationJob(memory.database, {
    items: [{ description: "Sofa", quantity: 2, unitAmount: 5000 }],
  });
  expect(await readJobTotal(memory.database, priced.jobId, EXAMPLE_WORK_OPTIONS)).toEqual(createMoney(10_000, "EUR"));
  const unpriced = await createTestQuotationJob(memory.database, { items: [{ description: "Sofa", quantity: 1 }] });
  expect(await readJobTotal(memory.database, unpriced.jobId, EXAMPLE_WORK_OPTIONS)).toBeNull();
  await expect(readJobTotal(memory.database, randomUUID(), EXAMPLE_WORK_OPTIONS)).rejects.toThrow("job-missing");
});
