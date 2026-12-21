import { afterAll, beforeAll, expect, test } from "vitest";
import { nextNumber, writeNumber } from "@sharadox/work-web-library/number-next";
import { setSequence } from "@sharadox/work-web-library/sequence-set";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const yearly = { prefix: "LPD-", yearly: true, digits: 4 };
const running = { prefix: "", yearly: false, digits: 1 };

test("writes a number with its prefix, year and padding", () => {
  expect(writeNumber(yearly, 2027, 1)).toBe("LPD-2027-0001");
  expect(writeNumber(yearly, 2027, 12345)).toBe("LPD-2027-12345");
  expect(writeNumber(running, 2027, 54)).toBe("54");
  expect(writeNumber({ prefix: "Q", yearly: false, digits: 3 }, 2027, 7)).toBe("Q007");
});

test("counts per kind, restarting each year in the company's time zone when yearly", async () => {
  const options = { timeZone: "Europe/Lisbon" };
  // Lisbon is on UTC in winter: 23:30 UTC on 31 December is still 2026 there.
  const lastDay = new Date("2026-12-31T23:30:00Z");
  const firstDay = new Date("2027-01-01T00:30:00Z");
  expect(await nextNumber(memory.database, "job", yearly, { ...options, now: lastDay })).toBe("LPD-2026-0001");
  expect(await nextNumber(memory.database, "job", yearly, { ...options, now: lastDay })).toBe("LPD-2026-0002");
  expect(await nextNumber(memory.database, "job", yearly, { ...options, now: firstDay })).toBe("LPD-2027-0001");
  expect(await nextNumber(memory.database, "quotation", yearly, { ...options, now: firstDay })).toBe("LPD-2027-0001");
  // Tokyo is already in 2027 at 23:30 UTC on 31 December.
  expect(await nextNumber(memory.database, "job", yearly, { timeZone: "Asia/Tokyo", now: lastDay })).toBe(
    "LPD-2027-0002",
  );
});

test("a running number continues from where the company's documents are", async () => {
  await setSequence(memory.database, { identifier: "quotation", lastValue: 53 });
  const now = new Date("2027-01-04T10:00:00Z");
  expect(await nextNumber(memory.database, "quotation", running, { timeZone: "Europe/Lisbon", now })).toBe("54");
  await setSequence(memory.database, { identifier: "quotation", lastValue: 60 });
  expect(await nextNumber(memory.database, "quotation", running, { timeZone: "Europe/Lisbon", now })).toBe("61");
  await expect(setSequence(memory.database, { identifier: "Quotation", lastValue: 1 })).rejects.toThrow(
    "sequence-invalid",
  );
  await expect(setSequence(memory.database, { identifier: "quotation", lastValue: -1 })).rejects.toThrow(
    "sequence-invalid",
  );
});
