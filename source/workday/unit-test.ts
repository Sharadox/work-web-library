import { expect, test } from "vitest";
import {
  addWorkdays,
  durationWorkdays,
  isWorkday,
  nextWorkday,
  subtractWorkdays,
  WORKDAY_MINUTES,
} from "@sharadox/work-web-library/workday";
import type { Weekday } from "@sharadox/time-web-library/zoned-time/type";

const WEEK: Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday"];
// 2027-01-04 is a Monday.

test("a workday is one of the company's weekdays", () => {
  expect(isWorkday("2027-01-04", WEEK)).toBe(true);
  expect(isWorkday("2027-01-09", WEEK)).toBe(false);
  expect(isWorkday("2027-01-10", ["sunday"])).toBe(true);
});

test("adding workdays skips the days off, and adding none keeps the day", () => {
  expect(addWorkdays("2027-01-04", 1, WEEK)).toBe("2027-01-05");
  expect(addWorkdays("2027-01-07", 3, WEEK)).toBe("2027-01-12");
  expect(addWorkdays("2027-01-09", 1, WEEK)).toBe("2027-01-11");
  expect(addWorkdays("2027-01-09", 0, WEEK)).toBe("2027-01-09");
  expect(addWorkdays("2027-01-12", -3, WEEK)).toBe("2027-01-07");
});

test("subtracting workdays goes back over the days off", () => {
  expect(subtractWorkdays("2027-01-12", 3, WEEK)).toBe("2027-01-07");
  expect(subtractWorkdays("2027-01-09", 1, WEEK)).toBe("2027-01-08");
  expect(subtractWorkdays("2027-01-04", 0, WEEK)).toBe("2027-01-04");
  expect(subtractWorkdays("2027-01-07", -3, WEEK)).toBe("2027-01-12");
});

test("the next workday is the day itself when it is one", () => {
  expect(nextWorkday("2027-01-04", WEEK)).toBe("2027-01-04");
  expect(nextWorkday("2027-01-09", WEEK)).toBe("2027-01-11");
});

test("no workday at all is refused rather than looping forever", () => {
  expect(() => addWorkdays("2027-01-04", 1, [])).toThrow(RangeError);
  expect(() => nextWorkday("2027-01-09", [])).toThrow(RangeError);
});

test("a duration in workdays of eight hours, rounded up, none for none", () => {
  expect(WORKDAY_MINUTES).toBe(480);
  expect(durationWorkdays(0)).toBe(0);
  expect(durationWorkdays(1)).toBe(1);
  expect(durationWorkdays(480)).toBe(1);
  expect(durationWorkdays(481)).toBe(2);
  expect(durationWorkdays(-5)).toBe(0);
});
