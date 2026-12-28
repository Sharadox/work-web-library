import { expect, test } from "vitest";
import { propagateDeadlines } from "@sharadox/work-web-library/deadline-propagate";
import type { DeadlineTask } from "@sharadox/work-web-library/deadline-propagate/type";
import type { Weekday } from "@sharadox/time-web-library/zoned-time/type";

const WEEK: Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday"];
const DAY = 480;
const task = (id: string, durationDays: number, requiredTaskIds: string[] = [], extra: Partial<DeadlineTask> = {}) => ({
  id,
  jobId: "job",
  requiredTaskIds,
  durationMinutes: durationDays * DAY,
  deadline: null,
  jobDeadline: "2027-01-15",
  ...extra,
});

test("the job deadline propagates backward through sewing (2 days) then upholstery (3 days)", () => {
  // Friday 2027-01-15: upholstery Wednesday to Friday, so sewing by Tuesday and cutting by the Friday before.
  const deadlines = propagateDeadlines(
    [task("cutting", 1), task("sewing", 2, ["cutting"]), task("upholstery", 3, ["sewing"])],
    { workdays: WEEK },
  );
  expect(deadlines.get("upholstery")).toBe("2027-01-15");
  expect(deadlines.get("sewing")).toBe("2027-01-12");
  expect(deadlines.get("cutting")).toBe("2027-01-08");
});

test("the strictest dependent wins, and a task's own earlier deadline wins over the propagated one", () => {
  const deadlines = propagateDeadlines(
    [
      task("measure", 0, [], { deadline: "2027-01-05" }),
      task("short", 1, ["measure"]),
      task("long", 4, ["measure"]),
      task("own", 1, [], { deadline: "2027-02-01" }),
    ],
    { workdays: WEEK },
  );
  expect(deadlines.get("measure")).toBe("2027-01-05");
  expect(deadlines.get("long")).toBe("2027-01-15");
  expect(propagateDeadlines([task("a", 1), task("b", 4, ["a"])], { workdays: WEEK }).get("a")).toBe("2027-01-11");
  expect(deadlines.get("own")).toBe("2027-01-15");
});

test("a deadline on a day off counts from the workday before it", () => {
  const deadlines = propagateDeadlines(
    [
      task("sewing", 1, [], { jobDeadline: "2027-01-16" }),
      task("upholstery", 3, ["sewing"], { jobDeadline: "2027-01-16" }),
    ],
    { workdays: WEEK },
  );
  expect(deadlines.get("upholstery")).toBe("2027-01-16");
  expect(deadlines.get("sewing")).toBe("2027-01-12");
});

test("without any deadline a task has none, and a zero-day dependent passes its own on", () => {
  const deadlines = propagateDeadlines(
    [
      task("free", 1, [], { jobDeadline: null }),
      task("before", 1, [], { jobDeadline: null }),
      task("check", 0, ["before"], { jobDeadline: null, deadline: "2027-01-07" }),
      task("loose", 1, ["missing"], { jobDeadline: null }),
    ],
    { workdays: WEEK },
  );
  expect(deadlines.has("free")).toBe(false);
  expect(deadlines.has("loose")).toBe(false);
  expect(deadlines.get("before")).toBe("2027-01-07");
});

test("a cycle ends instead of looping forever", () => {
  const deadlines = propagateDeadlines([task("a", 1, ["b"]), task("b", 1, ["a"])], { workdays: WEEK });
  expect(deadlines.size).toBe(2);
});
