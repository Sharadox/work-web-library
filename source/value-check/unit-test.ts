import { expect, test } from "vitest";
import {
  IDENTIFIER_PATTERN,
  checkAmount,
  checkDate,
  checkPriority,
  checkQuantity,
  checkText,
} from "@sharadox/work-web-library/value-check";

test("trims a typed text and refuses an empty or long one with the reason given", () => {
  expect(checkText("  Living Room ", 20, "title-invalid")).toBe("Living Room");
  expect(() => checkText("   ", 20, "title-invalid")).toThrow("title-invalid");
  expect(() => checkText("a".repeat(21), 20, "note-invalid")).toThrow("note-invalid");
});

test("accepts real calendar dates only", () => {
  expect(checkDate("2028-02-29")).toBe("2028-02-29");
  for (const wrong of ["2027-02-29", "2027-13-01", "27-01-01", "2027-1-1", " 2027-01-01", "tomorrow"]) {
    expect(() => checkDate(wrong)).toThrow("date-invalid");
  }
});

test("accepts whole priorities a Postgres integer holds", () => {
  expect(checkPriority(-5)).toBe(-5);
  expect(checkPriority(2_147_483_647)).toBe(2_147_483_647);
  expect(checkPriority(-2_147_483_648)).toBe(-2_147_483_648);
  expect(() => checkPriority(-2_147_483_649)).toThrow("priority-invalid");
  expect(() => checkPriority(1.5)).toThrow("priority-invalid");
  expect(() => checkPriority(2_147_483_648)).toThrow("priority-invalid");
});

test("accepts safe whole amounts from the minimum", () => {
  expect(checkAmount(0, "price-invalid")).toBe(0);
  expect(() => checkAmount(-1, "price-invalid")).toThrow("price-invalid");
  expect(() => checkAmount(0, "discount-invalid", 1)).toThrow("discount-invalid");
  expect(() => checkAmount(0.5, "price-invalid")).toThrow("price-invalid");
  expect(() => checkAmount(Number.MAX_SAFE_INTEGER + 1, "price-invalid")).toThrow("price-invalid");
});

test("names kebab-case identifiers", () => {
  expect(IDENTIFIER_PATTERN.test("standard-23")).toBe(true);
  expect(IDENTIFIER_PATTERN.test("Standard")).toBe(false);
  expect(IDENTIFIER_PATTERN.test("a--b")).toBe(false);
});

test("accepts quantities above 0 with at most 3 decimals", () => {
  expect(checkQuantity(2.405)).toBe(2.405);
  expect(checkQuantity(999_999_999)).toBe(999_999_999);
  for (const wrong of [0, -1, 2.4051, 1_000_000_000, Number.NaN])
    expect(() => checkQuantity(wrong)).toThrow("quantity-invalid");
});
