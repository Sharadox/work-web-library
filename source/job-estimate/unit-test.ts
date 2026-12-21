import { expect, test } from "vitest";
import { estimateJobs } from "@sharadox/work-web-library/job-estimate";
import type { EstimateOptions, EstimateTask } from "@sharadox/work-web-library/job-estimate/type";

// 2027-01-04 is a Monday; a workday is 8 hours.
const DAY = 480;
const SEWER = "role-sewer";
const UPHOLSTERER = "role-upholsterer";
const OPTIONS: EstimateOptions = {
  today: "2027-01-04",
  workers: [
    { accountId: "ana", roleIds: [SEWER], absences: [] },
    { accountId: "rui", roleIds: [UPHOLSTERER], absences: [] },
  ],
  workdays: ["monday", "tuesday", "wednesday", "thursday", "friday"],
  hours: ["09:00", "17:00"],
  deadlineWindowDays: 7,
};
const task = (id: string, extra: Partial<EstimateTask> = {}): EstimateTask => ({
  id,
  jobId: "job-1",
  jobNumber: "LPD-2027-0001",
  clientId: "client",
  itemId: "item",
  itemPosition: 1,
  position: 1,
  taskTypeId: "sewing",
  roleIds: [SEWER],
  assigneeIds: [],
  state: "ready",
  jobPriority: 0,
  taskPriority: 0,
  deadline: null,
  acceptedAt: new Date("2026-12-01T00:00:00Z"),
  sentAt: null,
  jobCreatedAt: new Date("2026-11-01T00:00:00Z"),
  availableOn: null,
  blockers: [],
  beforeAcceptance: false,
  jobAccepted: true,
  requiredTaskIds: [],
  durationMinutes: DAY,
  materialExpectedOn: null,
  appointmentOn: null,
  ...extra,
});
const span = (estimate: ReturnType<typeof estimateJobs>, id: string) => estimate.tasks.get(id);
const job = (jobId: string, extra: Partial<EstimateTask> = {}) => ({
  jobId,
  jobNumber: jobId === "job-2" ? "LPD-2027-0002" : "LPD-2027-0001",
  acceptedAt: new Date(jobId === "job-2" ? "2026-12-02T00:00:00Z" : "2026-12-01T00:00:00Z"),
  ...extra,
});

test("sewing (2 days) then upholstery (3 days): the job finishes on the Friday", () => {
  const estimate = estimateJobs(
    [
      task("upholstery", { roleIds: [UPHOLSTERER], durationMinutes: 3 * DAY, requiredTaskIds: ["sewing"] }),
      task("sewing", { durationMinutes: 2 * DAY }),
    ],
    OPTIONS,
  );
  expect(span(estimate, "sewing")).toEqual({ startOn: "2027-01-04", finishOn: "2027-01-05" });
  expect(span(estimate, "upholstery")).toEqual({ startOn: "2027-01-06", finishOn: "2027-01-08" });
  expect(estimate.jobs).toEqual([{ jobId: "job-1", finishOn: "2027-01-08", uncertain: false }]);
});

test("tasks are taken in the global feed order: acceptance first, unless a priority says otherwise", () => {
  const tasks = [task("second", job("job-2")), task("first", job("job-1"))];
  const plain = estimateJobs(tasks, OPTIONS);
  expect(plain.jobs).toEqual([
    { jobId: "job-1", finishOn: "2027-01-04", uncertain: false },
    { jobId: "job-2", finishOn: "2027-01-05", uncertain: false },
  ]);
  const pushed = estimateJobs([task("second", job("job-2", { jobPriority: 1 })), task("first", job("job-1"))], OPTIONS);
  expect(pushed.jobs.map((each) => each.finishOn)).toEqual(["2027-01-05", "2027-01-04"]);
});

test("half days fill one day, and a dependent starts the moment its dependency ends", () => {
  const estimate = estimateJobs(
    [
      task("morning", { durationMinutes: DAY / 2 }),
      task("afternoon", { durationMinutes: DAY / 2, position: 2 }),
      task("after", { roleIds: [UPHOLSTERER], durationMinutes: DAY / 2, requiredTaskIds: ["morning"] }),
      task("next-day", { durationMinutes: 1, position: 3 }),
    ],
    OPTIONS,
  );
  expect(span(estimate, "afternoon")).toEqual({ startOn: "2027-01-04", finishOn: "2027-01-04" });
  expect(span(estimate, "after")).toEqual({ startOn: "2027-01-04", finishOn: "2027-01-04" });
  expect(span(estimate, "next-day")).toEqual({ startOn: "2027-01-05", finishOn: "2027-01-05" });
});

test("a task over a weekend finishes on the Monday, and a started one has half its duration left", () => {
  const estimate = estimateJobs(
    [
      task("started", { state: "started", durationMinutes: 4 * DAY }),
      task("long", {
        durationMinutes: 3 * DAY,
        requiredTaskIds: ["started"],
        roleIds: [UPHOLSTERER],
        availableOn: "2027-01-07",
      }),
    ],
    OPTIONS,
  );
  expect(span(estimate, "started")).toEqual({ startOn: "2027-01-04", finishOn: "2027-01-05" });
  expect(span(estimate, "long")).toEqual({ startOn: "2027-01-07", finishOn: "2027-01-11" });
});

test("nothing starts before its available date, its appointment or its materials, nor on a day off", () => {
  const estimate = estimateJobs(
    [
      task("available", { availableOn: "2027-01-09" }),
      task("appointment", { appointmentOn: "2027-01-07", roleIds: [UPHOLSTERER] }),
      task("material", { materialExpectedOn: "2027-01-05", jobId: "job-2", roleIds: [UPHOLSTERER], position: 2 }),
      task("past", { availableOn: "2026-12-01", jobId: "job-3", roleIds: [UPHOLSTERER], position: 3 }),
    ],
    OPTIONS,
  );
  expect(span(estimate, "available")).toEqual({ startOn: "2027-01-11", finishOn: "2027-01-11" });
  expect(span(estimate, "appointment")?.startOn).toBe("2027-01-07");
  expect(span(estimate, "material")?.startOn).toBe("2027-01-05");
  expect(span(estimate, "past")?.startOn).toBe("2027-01-04");
  expect(estimate.jobs.every((each) => !each.uncertain)).toBe(true);
});

test("materials of unknown arrival count a week and make the estimate uncertain", () => {
  const estimate = estimateJobs(
    [task("waiting", { materialExpectedOn: "unknown" }), task("other", job("job-2"))],
    OPTIONS,
  );
  expect(span(estimate, "waiting")?.startOn).toBe("2027-01-11");
  expect(estimate.jobs).toEqual([
    { jobId: "job-1", finishOn: "2027-01-11", uncertain: true },
    { jobId: "job-2", finishOn: "2027-01-04", uncertain: false },
  ]);
});

test("absences take away a worker's days, and the earliest worker takes the task", () => {
  const workers = [
    { accountId: "ana", roleIds: [SEWER], absences: [{ startsOn: "2027-01-04", endsOn: "2027-01-05" }] },
    { accountId: "eva", roleIds: [SEWER, UPHOLSTERER], absences: [{ startsOn: "2027-01-04", endsOn: "2027-01-04" }] },
  ];
  const estimate = estimateJobs([task("a"), task("b", { position: 2 })], { ...OPTIONS, workers });
  expect(span(estimate, "a")).toEqual({ startOn: "2027-01-05", finishOn: "2027-01-05" });
  expect(span(estimate, "b")).toEqual({ startOn: "2027-01-06", finishOn: "2027-01-06" });
});

test("an assigned task goes to its assignee, even when someone else is free", () => {
  const workers = [
    { accountId: "ana", roleIds: [SEWER], absences: [] },
    { accountId: "eva", roleIds: [SEWER], absences: [] },
  ];
  const estimate = estimateJobs(
    [task("a", { assigneeIds: ["eva"] }), task("b", { assigneeIds: ["eva"], position: 2 })],
    { ...OPTIONS, workers },
  );
  expect(span(estimate, "b")).toEqual({ startOn: "2027-01-05", finishOn: "2027-01-05" });
});

test("a task nobody can do sits at its earliest date, using nothing, and makes the job uncertain", () => {
  const estimate = estimateJobs(
    [
      task("nobody", { roleIds: ["role-painter"], availableOn: "2027-01-09" }),
      task("absent-assignee", { assigneeIds: ["gone"], jobId: "job-2" }),
      task("after", { requiredTaskIds: ["nobody"] }),
    ],
    OPTIONS,
  );
  expect(span(estimate, "nobody")).toEqual({ startOn: "2027-01-11", finishOn: "2027-01-11" });
  expect(span(estimate, "after")?.startOn).toBe("2027-01-11");
  expect(estimate.jobs).toEqual([
    { jobId: "job-1", finishOn: "2027-01-11", uncertain: true },
    { jobId: "job-2", finishOn: "2027-01-04", uncertain: true },
  ]);
});

test("a dependency is placed before its dependent, whatever the order says, and a task without duration takes no time", () => {
  const estimate = estimateJobs(
    [
      task("urgent", { taskPriority: 5, requiredTaskIds: ["base", "finished-elsewhere"] }),
      task("base", { position: 2 }),
      task("check", { durationMinutes: 0, requiredTaskIds: ["urgent"], position: 3 }),
    ],
    OPTIONS,
  );
  expect(span(estimate, "base")?.finishOn).toBe("2027-01-04");
  expect(span(estimate, "urgent")).toEqual({ startOn: "2027-01-05", finishOn: "2027-01-05" });
  expect(span(estimate, "check")).toEqual({ startOn: "2027-01-06", finishOn: "2027-01-06" });
});

test("a cycle ends, and impossible settings are refused rather than looping forever", () => {
  const estimate = estimateJobs(
    [task("a", { requiredTaskIds: ["b"] }), task("b", { requiredTaskIds: ["a"] })],
    OPTIONS,
  );
  expect(estimate.tasks.size).toBe(2);
  expect(() => estimateJobs([task("a")], { ...OPTIONS, hours: ["09:00", "09:00"] })).toThrow(RangeError);
  expect(() => estimateJobs([task("a")], { ...OPTIONS, workdays: [] })).toThrow(RangeError);
  expect(estimateJobs([], OPTIONS)).toEqual({ jobs: [], tasks: new Map() });
});
