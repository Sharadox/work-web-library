import { expect, test } from "vitest";
import { checkTaskDate, checkTaskPriority, checkTaskText } from "@sharadox/work-web-library/task-value-check";

test("a typed text is trimmed, and refused empty or too long", () => {
  expect(checkTaskText("  Call first. ", 20, "note-invalid")).toBe("Call first.");
  expect(() => checkTaskText("   ", 20, "note-invalid")).toThrow("note-invalid");
  expect(() => checkTaskText("a".repeat(21), 20, "reason-invalid")).toThrow("reason-invalid");
});

test("a date is a calendar day written yyyy-mm-dd", () => {
  expect(checkTaskDate("2027-02-28")).toBe("2027-02-28");
  expect(() => checkTaskDate("2027-02-30")).toThrow("date-invalid");
  expect(() => checkTaskDate("28/02/2027")).toThrow("date-invalid");
});

test("a priority is a whole number a Postgres integer holds", () => {
  expect(checkTaskPriority(-3)).toBe(-3);
  expect(() => checkTaskPriority(1.5)).toThrow("priority-invalid");
  expect(() => checkTaskPriority(2_147_483_648)).toThrow("priority-invalid");
  expect(() => checkTaskPriority(-2_147_483_649)).toThrow("priority-invalid");
});
