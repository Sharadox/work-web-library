import { expect, test } from "vitest";
import { checkDate } from "@sharadox/work-web-library/date-check";

test("passes a calendar date and refuses anything else", () => {
  expect(checkDate("2028-02-29")).toBe("2028-02-29");
  for (const date of ["2027-02-29", "2027-13-01", "2027-1-01", " 2027-01-01", "today"])
    expect(() => checkDate(date)).toThrow("date-invalid");
});
