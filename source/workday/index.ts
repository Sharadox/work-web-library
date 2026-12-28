import { addDays } from "@sharadox/time-web-library/day-add";
import { zonedParts } from "@sharadox/time-web-library/zoned-time";
import type { Weekday } from "@sharadox/time-web-library/zoned-time/type";

/** The minutes of a workday when counting durations: 8 hours. */
export const WORKDAY_MINUTES = 480;

const refuseNone = (workdays: readonly Weekday[]) => {
  if (workdays.length === 0) throw new RangeError("There is no workday.");
};

/**
 * Whether a date (`yyyy-mm-dd`) falls on one of the company's workdays.
 *
 * @example
 * isWorkday("2027-01-09", ["monday", "tuesday", "wednesday", "thursday", "friday"]); // false (a Saturday)
 */
export function isWorkday(date: string, workdays: readonly Weekday[]): boolean {
  return workdays.includes(zonedParts(new Date(`${date}T12:00:00Z`), "UTC").weekday);
}

/**
 * The date `count` workdays after a date (before it when negative); 0 keeps the date, workday or not. Throws
 * `RangeError` when there is no workday at all.
 *
 * @example
 * addWorkdays("2027-01-08", 1, ["monday", "tuesday", "wednesday", "thursday", "friday"]); // "2027-01-11"
 */
export function addWorkdays(date: string, count: number, workdays: readonly Weekday[]): string {
  refuseNone(workdays);
  const step = count < 0 ? -1 : 1;
  let day = date;
  for (let left = Math.abs(count); left > 0;) {
    day = addDays(day, step);
    if (isWorkday(day, workdays)) left -= 1;
  }
  return day;
}

/**
 * The date `count` workdays before a date.
 *
 * @example
 * subtractWorkdays("2027-01-11", 1, ["monday", "tuesday", "wednesday", "thursday", "friday"]); // "2027-01-08"
 */
export function subtractWorkdays(date: string, count: number, workdays: readonly Weekday[]): string {
  return addWorkdays(date, -count, workdays);
}

/**
 * The first workday on or after a date: the date itself when it is one.
 *
 * @example
 * nextWorkday("2027-01-09", ["monday", "tuesday", "wednesday", "thursday", "friday"]); // "2027-01-11"
 */
export function nextWorkday(date: string, workdays: readonly Weekday[]): string {
  refuseNone(workdays);
  let day = date;
  while (!isWorkday(day, workdays)) day = addDays(day, 1);
  return day;
}

/**
 * A duration in workdays of 8 hours, rounded up; 0 for none.
 *
 * @example
 * durationWorkdays(600); // 2
 */
export function durationWorkdays(minutes: number): number {
  return minutes > 0 ? Math.ceil(minutes / WORKDAY_MINUTES) : 0;
}
