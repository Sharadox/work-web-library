import { expect, test } from "vitest";
import { currentTime, EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";

test("the current time is the options' clock, else the system's", () => {
  const fixed = new Date("2027-01-04T10:00:00Z");
  expect(currentTime({ now: () => fixed })).toBe(fixed);
  const before = Date.now();
  expect(currentTime(EXAMPLE_WORK_OPTIONS).getTime()).toBeGreaterThanOrEqual(before);
});
