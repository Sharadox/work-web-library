import { expect, test } from "vitest";
import { propagateDeadlines } from "@sharadox/work-web-library/deadline-propagate";
import {
  compareFeedTasks,
  firstPriority,
  orderTasks,
  rankTask,
  selectFeed,
} from "@sharadox/work-web-library/feed-order";
import type { FeedSelectOptions, FeedTask } from "@sharadox/work-web-library/feed-order/type";
import { readTaskState } from "@sharadox/work-web-library/task-state";
import type { Blocker, OpenTaskState, TaskFacts } from "@sharadox/work-web-library/task-state/type";
import type { Weekday } from "@sharadox/time-web-library/zoned-time/type";

const TODAY = "2027-01-04"; // a Monday
const T1 = new Date("2026-12-01T10:00:00Z");
const T2 = new Date("2026-12-02T10:00:00Z");
const SEWER = "role-sewer";
const ANA = "account-ana";
const RUI = "account-rui";

const task = (id: string, extra: Partial<FeedTask> = {}): FeedTask => ({
  id,
  jobId: "job-1",
  jobNumber: "LPD-2027-0001",
  clientId: "client-1",
  itemId: "item-1",
  itemPosition: 1,
  position: 1,
  taskTypeId: "sewing",
  roleIds: [SEWER],
  assigneeIds: [],
  state: "ready",
  jobPriority: 0,
  taskPriority: 0,
  deadline: null,
  acceptedAt: T1,
  sentAt: T1,
  jobCreatedAt: T1,
  availableOn: null,
  blockers: [],
  beforeAcceptance: false,
  jobAccepted: true,
  ...extra,
});
const jobTwo = (id: string, extra: Partial<FeedTask> = {}) =>
  task(id, { jobId: "job-2", jobNumber: "LPD-2027-0002", acceptedAt: T2, ...extra });
const OPTIONS: FeedSelectOptions = {
  accountId: ANA,
  roleIds: [SEWER],
  today: TODAY,
  deadlineWindowDays: 7,
  showUpcomingDays: 14,
};
const readOpen = (facts: TaskFacts) => readTaskState(facts) as OpenTaskState;
const ids = (entries: { task: FeedTask }[]) => entries.map((entry) => entry.task.id);
const now = (tasks: FeedTask[], options: Partial<FeedSelectOptions> = {}) =>
  ids(selectFeed(tasks, { ...OPTIONS, ...options }).now);

// The plan's test vectors.

test("two jobs accepted at t1 < t2, no priorities: every ready task of job 1 comes before job 2's", () => {
  const tasks = [
    jobTwo("2a", { position: 0, itemPosition: 0 }),
    task("1b", { position: 9, itemPosition: 5 }),
    jobTwo("2b"),
    task("1a", { itemId: null, itemPosition: null }),
  ];
  expect(now(tasks)).toEqual(["1b", "1a", "2a", "2b"]);
});

test("job 2 with a job priority of 1 comes first", () => {
  expect(now([task("1a"), jobTwo("2a", { jobPriority: 1 }), jobTwo("2b", { jobPriority: 1 })])).toEqual([
    "2a",
    "2b",
    "1a",
  ]);
});

test("a job with a deadline within the window comes before one without, when P is equal", () => {
  expect(now([task("1a"), jobTwo("2a", { deadline: "2027-01-11" })])).toEqual(["2a", "1a"]);
  expect(now([task("1a"), jobTwo("2a", { deadline: "2026-12-20" })])).toEqual(["2a", "1a"]);
});

test("the job deadline propagates backward: sewing's D is the deadline minus upholstery's 3 days", () => {
  const workdays: Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday"];
  const deadlines = propagateDeadlines(
    [
      {
        id: "sewing",
        jobId: "job-1",
        requiredTaskIds: [],
        durationMinutes: 960,
        deadline: null,
        jobDeadline: "2027-01-15",
      },
      {
        id: "upholstery",
        jobId: "job-1",
        requiredTaskIds: ["sewing"],
        durationMinutes: 1440,
        deadline: null,
        jobDeadline: "2027-01-15",
      },
    ],
    { workdays },
  );
  const entry = rankTask(task("sewing", { deadline: deadlines.get("sewing") ?? null }), OPTIONS);
  expect(entry.deadline).toBe("2027-01-12");
  expect(entry.urgent).toBe(false);
});

test("a task depending on an unfinished one is in Next with the reason dependency", () => {
  const blockers: Blocker[] = [{ kind: "dependency", subjectId: "cutting", expectedOn: null }];
  const state = readOpen({
    canceled: false,
    finished: false,
    onHold: false,
    started: false,
    blockers,
    availableOn: null,
    today: TODAY,
  });
  const feed = selectFeed([task("sewing", { state, blockers })], OPTIONS);
  expect(feed.now).toEqual([]);
  expect(feed.next.map((entry) => [entry.task.id, entry.blockers.map((blocker) => blocker.kind)])).toEqual([
    ["sewing", ["dependency"]],
  ]);
});

test("a job starting tomorrow has every task scheduled, in Next", () => {
  const facts = { canceled: false, finished: false, onHold: false, started: false, blockers: [], today: TODAY };
  const tasks = ["a", "b"].map((id) =>
    task(id, { availableOn: "2027-01-05", state: readOpen({ ...facts, availableOn: "2027-01-05" }) }),
  );
  expect(tasks.map((each) => each.state)).toEqual(["scheduled", "scheduled"]);
  const feed = selectFeed(tasks, OPTIONS);
  expect(feed.now).toEqual([]);
  expect(ids(feed.next)).toEqual(["a", "b"]);
});

test("a material line arriving makes the task ready on the next read", () => {
  const facts = { canceled: false, finished: false, onHold: false, started: false, availableOn: null, today: TODAY };
  const waiting: Blocker[] = [{ kind: "material", subjectId: "line", expectedOn: "2027-01-06" }];
  const before = readOpen({ ...facts, blockers: waiting });
  expect(ids(selectFeed([task("a", { state: before, blockers: waiting })], OPTIONS).next)).toEqual(["a"]);
  const after = readOpen({ ...facts, blockers: [] });
  expect(now([task("a", { state: after })])).toEqual(["a"]);
});

test("assigned tasks show only for their assignees; others with the Role see them under Assigned to Others", () => {
  const tasks = [task("mine", { assigneeIds: [ANA] }), task("his", { assigneeIds: [RUI] }), task("open")];
  const feed = selectFeed(tasks, OPTIONS);
  expect(ids(feed.now)).toEqual(["mine", "open"]);
  expect(ids(feed.assignedToOthers)).toEqual(["his"]);
  const rui = selectFeed(tasks, { ...OPTIONS, accountId: RUI, roleIds: [] });
  expect(ids(rui.now)).toEqual(["his"]);
  expect(rui.assignedToOthers).toEqual([]);
});

test("a Role-less account sees nothing", () => {
  const feed = selectFeed([task("a"), task("b", { state: "blocked" }), task("c", { assigneeIds: [RUI] })], {
    ...OPTIONS,
    roleIds: [],
  });
  expect(feed).toEqual({ now: [], next: [], onHold: [], assignedToOthers: [] });
});

test("a negative P sinks a task below every P = 0 task, deadlines included", () => {
  expect(
    now([
      task("sunk", { taskPriority: -1, deadline: "2026-12-01" }),
      jobTwo("plain"),
      jobTwo("due", { deadline: "2027-01-05" }),
    ]),
  ).toEqual(["due", "plain", "sunk"]);
});

// The rest of the order and the feed.

test("started before ready, then P, U, D, A, job number, item position, task position and id", () => {
  const tasks = [
    task("id-b", { position: 3 }),
    task("id-a", { position: 3 }),
    task("position", { position: 2 }),
    task("job-task", { itemId: null, itemPosition: null, position: 0 }),
    task("item", { itemPosition: 0, position: 9 }),
    task("number", { jobNumber: "LPD-2026-0099", jobId: "job-0" }),
    task("acceptance", { acceptedAt: new Date("2026-11-01T00:00:00Z"), jobNumber: "LPD-2027-0009" }),
    task("later-deadline", { deadline: "2027-01-10" }),
    task("deadline", { deadline: "2027-01-08" }),
    task("far-deadline", { deadline: "2027-03-01" }),
    task("priority", { taskPriority: 2 }),
    task("started", { state: "started", taskPriority: -5 }),
  ];
  expect(ids(orderTasks(tasks, OPTIONS))).toEqual([
    "started",
    "priority",
    "deadline",
    "later-deadline",
    "far-deadline",
    "acceptance",
    "number",
    "item",
    "position",
    "id-a",
    "id-b",
    "job-task",
  ]);
  expect(compareFeedTasks(rankTask(task("x"), OPTIONS), rankTask(task("x"), OPTIONS))).toBe(0);
});

test("the acceptance time falls back to the quotation's sending, then the job's creation", () => {
  const tasks = [
    task("created", { acceptedAt: null, sentAt: null, jobCreatedAt: new Date("2026-11-03T00:00:00Z") }),
    task("sent", { acceptedAt: null, sentAt: new Date("2026-11-02T00:00:00Z"), jobCreatedAt: T2 }),
    task("accepted", { acceptedAt: new Date("2026-11-04T00:00:00Z") }),
  ];
  expect(ids(orderTasks(tasks, OPTIONS))).toEqual(["sent", "created", "accepted"]);
});

test("unassigned tasks need the Role, and an accepted job or a task type allowed before acceptance", () => {
  const tasks = [
    task("other-role", { roleIds: ["role-fitter"] }),
    task("not-accepted", { jobAccepted: false }),
    task("measure", { jobAccepted: false, beforeAcceptance: true }),
    task("other-assigned", { roleIds: ["role-fitter"], assigneeIds: [RUI] }),
  ];
  const feed = selectFeed(tasks, OPTIONS);
  expect(ids(feed.now)).toEqual(["measure"]);
  expect(feed.assignedToOthers).toEqual([]);
});

test("Next is ordered by the earliest date a task could become ready, unknown last, then by the keys", () => {
  const material = (expectedOn: string | null): Blocker => ({ kind: "material", subjectId: null, expectedOn });
  const tasks = [
    task("unknown", { state: "blocked", blockers: [material(null)], taskPriority: 5 }),
    task("late", { state: "scheduled", availableOn: "2027-01-12" }),
    task("both", {
      state: "blocked",
      availableOn: "2027-01-05",
      blockers: [material("2027-01-09"), material("2027-01-07")],
    }),
    task("soon", { state: "scheduled", availableOn: "2027-01-06" }),
    task("soon-first", { state: "scheduled", availableOn: "2027-01-06", taskPriority: 1 }),
    task("too-far", { state: "scheduled", availableOn: "2027-01-19" }),
    task("unknown-low", { state: "blocked", blockers: [material(null)] }),
  ];
  expect(ids(selectFeed(tasks, OPTIONS).next)).toEqual([
    "soon-first",
    "soon",
    "both",
    "late",
    "unknown",
    "unknown-low",
  ]);
  expect(ids(selectFeed(tasks, { ...OPTIONS, showUpcomingDays: 15 }).next)).toContain("too-far");
});

test("tasks on hold have their own list, and Assigned to Others ignores P", () => {
  const tasks = [
    task("held-low", { state: "on-hold" }),
    task("held-high", { state: "on-hold", taskPriority: 3 }),
    jobTwo("other-2", { assigneeIds: [RUI], taskPriority: 9 }),
    task("other-job-task", { assigneeIds: [RUI], itemId: null, itemPosition: null }),
    task("other-1b", { assigneeIds: [RUI], position: 2 }),
    task("other-1a", { assigneeIds: [RUI], position: 2, itemPosition: 0 }),
  ];
  const feed = selectFeed(tasks, OPTIONS);
  expect(ids(feed.onHold)).toEqual(["held-high", "held-low"]);
  expect(ids(feed.assignedToOthers)).toEqual(["other-1a", "other-1b", "other-job-task", "other-2"]);
});

test("a filter narrows every list", () => {
  const tasks = [
    task("sewing"),
    task("fitting", { taskTypeId: "fitting", roleIds: [SEWER, "role-fitter"] }),
    jobTwo("job-two", { clientId: "client-2" }),
    task("due-soon", { deadline: "2027-01-06" }),
    task("later", { state: "scheduled", availableOn: "2027-01-10" }),
  ];
  const filtered = (filter: FeedSelectOptions["filter"]) => {
    const feed = selectFeed(tasks, { ...OPTIONS, filter });
    return [...ids(feed.now), ...ids(feed.next)];
  };
  expect(filtered({})).toHaveLength(5);
  expect(filtered({ taskTypeIds: ["fitting"] })).toEqual(["fitting"]);
  expect(filtered({ roleIds: ["role-fitter"] })).toEqual(["fitting"]);
  expect(filtered({ jobIds: ["job-2"] })).toEqual(["job-two"]);
  expect(filtered({ clientIds: ["client-2"] })).toEqual(["job-two"]);
  expect(filtered({ from: "2027-01-07" })).not.toContain("due-soon");
  expect(filtered({ to: "2027-01-09" })).not.toContain("later");
  expect(filtered({ from: "2027-01-06", to: "2027-01-10" })).toHaveLength(5);
});

test("Put First gives the highest P of the feed plus one", () => {
  const feed = selectFeed([task("a", { jobPriority: 2, taskPriority: 1 }), task("b")], OPTIONS);
  expect(firstPriority(feed.now, 1)).toBe(3);
  expect(firstPriority([], 0)).toBe(1);
  expect(firstPriority([{ priority: -3 }], 0)).toBe(-2);
});

test("a scheduled task without an available date still shows in Next, last", () => {
  const tasks = [
    task("undated", { state: "scheduled" }),
    task("dated", { state: "scheduled", availableOn: "2027-01-08" }),
  ];
  expect(ids(selectFeed(tasks, OPTIONS).next)).toEqual(["dated", "undated"]);
});
