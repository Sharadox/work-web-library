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

test("writes a document number as <year>/<number> with a slash separator, unpadded", () => {
  const document = { prefix: "", yearly: true, digits: 1, separator: "/" };
  expect(writeNumber(document, 2027, 1)).toBe("2027/1");
  expect(writeNumber(document, 2027, 12)).toBe("2027/12");
  expect(writeNumber({ ...document, prefix: "OR " }, 2026, 3)).toBe("OR 2026/3");
});

test("one counter per type and year: each restarts at 1 every year, and two at once never share a number", async () => {
  const document = { prefix: "", yearly: true, digits: 1, separator: "/" };
  const options = { timeZone: "Europe/Lisbon" };
  const in2030 = new Date("2030-06-01T10:00:00Z");
  const in2031 = new Date("2031-01-01T00:00:30Z");
  const numbers = await Promise.all(
    Array.from({ length: 8 }, () =>
      memory.database
        .transaction()
        .execute((transaction) => nextNumber(transaction, "payment-request", document, { ...options, now: in2030 })),
    ),
  );
  expect(numbers.toSorted((first, second) => first.localeCompare(second, "en", { numeric: true }))).toEqual(
    Array.from({ length: 8 }, (_, index) => `2030/${index + 1}`),
  );
  expect(await nextNumber(memory.database, "quotation", document, { ...options, now: in2030 })).toBe("2030/1");
  expect(await nextNumber(memory.database, "payment-request", document, { ...options, now: in2031 })).toBe("2031/1");
  expect(await nextNumber(memory.database, "quotation", document, { ...options, now: in2031 })).toBe("2031/1");
});
