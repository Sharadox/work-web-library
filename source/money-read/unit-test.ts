import { expect, test } from "vitest";
import { readMoney } from "@sharadox/work-web-library/money-read";

test("reads an amount column as money", () => {
  expect(readMoney("12345", "EUR")).toEqual({ amount: 12345, currency: "EUR" });
  expect(readMoney(0, "EUR")).toEqual({ amount: 0, currency: "EUR" });
});
