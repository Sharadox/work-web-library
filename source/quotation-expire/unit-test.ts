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

test("expires every sent quotation past its last day in the company's time zone, and only those", async () => {
  const lastDayToday = await createTestQuotation(memory.database, options, { validityDays: 0, sent: true });
  const lastDayLater = await createTestQuotation(memory.database, options, { validityDays: 1, sent: true });
  const draft = await createTestQuotation(memory.database, options, { validityDays: 0 });
  const declined = await createTestQuotation(memory.database, options, { validityDays: 0, sent: true });
  await memory.database.insertInto("quotation_declined").values({ quotation_id: declined.quotationId }).execute();
  const withdrawn = await createTestQuotation(memory.database, options, { validityDays: 0, sent: true });
  await memory.database.insertInto("quotation_withdrawn").values({ quotation_id: withdrawn.quotationId }).execute();
  // 23:30 UTC on the 4th is still the 4th in Lisbon: nothing has passed its day yet.
  expect(await expireQuotations(memory.database, { ...options, now: () => new Date("2027-01-04T23:30:00Z") })).toEqual(
    [],
  );
  const nextDay = { ...options, now: () => new Date("2027-01-05T00:30:00Z") };
  expect(await expireQuotations(memory.database, nextDay)).toEqual([lastDayToday.quotationId]);
  expect(await stateOf(lastDayToday.quotationId)).toBe("expired");
  expect(await expireQuotations(memory.database, nextDay)).toEqual([]);
  expect(await stateOf(lastDayLater.quotationId)).toBe("sent");
  expect(await stateOf(draft.quotationId)).toBe("draft");
  const later = { ...options, now: () => new Date("2027-01-06T12:00:00Z") };
  expect(await expireQuotations(memory.database, later)).toEqual([lastDayLater.quotationId]);
});
