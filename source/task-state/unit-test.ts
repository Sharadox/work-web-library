import { expect, test } from "vitest";
import { availableDate, readTaskState, TASK_STATES } from "@sharadox/work-web-library/task-state";
import type { TaskFacts } from "@sharadox/work-web-library/task-state/type";

const OPEN: TaskFacts = {
  canceled: false,
  finished: false,
  onHold: false,
  started: false,
  blockers: [],
  availableOn: null,
  today: "2027-01-04",
};
const MATERIAL = { kind: "material", subjectId: "line", expectedOn: "2027-01-08" } as const;

test("the first rule that holds decides, in the plan's order", () => {
  const everything = { ...OPEN, canceled: true, finished: true, onHold: true, started: true, blockers: [MATERIAL] };
  expect(readTaskState(everything)).toBe("canceled");
  expect(readTaskState({ ...everything, canceled: false })).toBe("finished");
  expect(readTaskState({ ...everything, canceled: false, finished: false })).toBe("on-hold");
  expect(readTaskState({ ...everything, canceled: false, finished: false, onHold: false })).toBe("started");
  expect(readTaskState({ ...OPEN, blockers: [MATERIAL], availableOn: "2027-02-01" })).toBe("blocked");
});

test("a task available after today is scheduled; today or before, or never delayed, it is ready", () => {
  expect(readTaskState({ ...OPEN, availableOn: "2027-01-05" })).toBe("scheduled");
  expect(readTaskState({ ...OPEN, availableOn: "2027-01-04" })).toBe("ready");
  expect(readTaskState({ ...OPEN, availableOn: "2026-12-31" })).toBe("ready");
  expect(readTaskState(OPEN)).toBe("ready");
});

test("the available date is the latest date given, or null when none is", () => {
  expect(availableDate(["2027-01-05", null, "2027-02-01", "2027-01-20"])).toBe("2027-02-01");
  expect(availableDate([null, null])).toBeNull();
  expect(availableDate([])).toBeNull();
});

test("every state is listed once", () => {
  expect(TASK_STATES).toEqual(["canceled", "finished", "on-hold", "started", "blocked", "scheduled", "ready"]);
});
