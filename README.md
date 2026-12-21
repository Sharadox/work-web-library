# @sharadox/work-web-library

Work for web applications: quotations, jobs, items, tasks and their dependencies, priorities, dates, holds, approvals,
change orders, time entries and each person's feed of tasks.

- **States computed from facts:** a quotation, a job, an item, a task and an approval each have a state read from the
  facts stored about them (`quotation_sent`, `task_hold`…), the first rule that holds; transitions are checked against
  the state and refused with a kebab-case identifier that an application translates.
- **Workdays:** dates are `yyyy-mm-dd` in the company's time zone, counted over the company's workdays; durations are
  workdays of 8 hours, rounded up. "Today" is always passed in, never read from a clock.
- **Deadlines:** a job's deadline propagates backward through its tasks' dependencies, so every task has its effective
  deadline D.
- **Each person's feed:** who sees which task (assignees, Roles, accepted jobs), split into Now, Next, On Hold and
  Assigned to Others, in one deterministic order: an explicit priority first, then urgent deadlines, then the order in
  which quotations were accepted.
- **The estimated finish:** a deterministic list schedule of every open task over the workers' capacity, giving each
  job the date shown to its client, or "week of" when uncertain.

Everything here is pure: no database, no clock, no network. The same functions serve pages, API routes and the hourly
jobs.

## Install

```sh
pnpm add @sharadox/work-web-library
```

## Configuration

Nothing to set. The company's settings are passed to each call: `workdays` (`Weekday[]` from
`@sharadox/time-web-library`), the workday `hours` (`["09:00", "17:00"]`), `deadlineWindowDays` (how near a deadline
makes a task urgent) and `showUpcomingDays` (how far ahead Next shows scheduled tasks).

## Example

```ts
import { availableDate, readTaskState } from "@sharadox/work-web-library/task-state";
import { checkTaskTransition } from "@sharadox/work-web-library/task-transition";
import { propagateDeadlines } from "@sharadox/work-web-library/deadline-propagate";
import { selectFeed } from "@sharadox/work-web-library/feed-order";
import { estimateJobs } from "@sharadox/work-web-library/job-estimate";

const workdays = ["monday", "tuesday", "wednesday", "thursday", "friday"] as const;
const today = "2027-01-04";

const state = readTaskState({ ...facts, availableOn: availableDate([jobStart, taskStart, appointmentDay]), today });
const refusal = checkTaskTransition(state, "start"); // null, or "task-blocked"…

const deadlines = propagateDeadlines(tasks, { workdays });
const feed = selectFeed(
  tasks.map((task) => ({ ...task, deadline: deadlines.get(task.id) ?? null })),
  { accountId, roleIds, today, deadlineWindowDays: 7, showUpcomingDays: 14 },
);

const { jobs } = estimateJobs(openTasks, {
  today,
  workers,
  workdays,
  hours: ["09:00", "17:00"],
  deadlineWindowDays: 7,
});
```

## API

Each export has its own entry point (`@sharadox/work-web-library/<name>`), its types at `<name>/type`. Dates are
`yyyy-mm-dd` strings in the company's time zone.

### States

- **`task-state`** `readTaskState(facts: TaskFacts)` → `TaskState`: `canceled`, `finished`, `on-hold`, `started`,
  `blocked` (a blocker exists), `scheduled` (available after today), otherwise `ready`. `availableDate(dates)` → the
  latest date given or null (the latest of `job_start`, `task_start` and the appointment's day). `TASK_STATES`. Types
  `TaskFacts`, `TaskState`, `OpenTaskState`, `Blocker` (`{ kind, subjectId, expectedOn }`), `BlockerKind`
  (`dependency`, `material`, `approval`, `payment`, `appointment`).
- **`task-transition`** `checkTaskTransition(state, transition)` → null when allowed, else a `TaskTransitionRefusal`:
  `task-canceled`, `task-finished`, `task-started`, `task-blocked`, `task-scheduled`, `task-on-hold`,
  `task-not-finished`, `task-not-on-hold`. `TASK_TRANSITIONS`: start from ready; finish from ready or started (finishing
  a ready task also writes `task_started`); hold from ready, started, scheduled or blocked; resume from on hold; reopen
  from finished; cancel from any open state.
- **`quotation-state`** `readQuotationState(facts)` → `draft`, `sent`, `accepted`, `declined`, `expired` or
  `withdrawn`. `checkQuotationTransition(state, "send" | "accept" | "decline" | "expire" | "withdraw" | "extend")` →
  null or `quotation-not-draft`, `quotation-not-sent`, `quotation-not-expired`, `quotation-not-open`.
  `QUOTATION_STATES`, `QUOTATION_TRANSITIONS` (accept, decline and expire only from sent; extend only from expired;
  withdraw from draft, sent or expired).
- **`job-state`** `readJobState(facts)` → `canceled`, `closed`, `delivered`, `in-progress`, `booked` (accepted, its
  start after today, no task started), `accepted`, `quoted`, `draft`. `JOB_STATES`.
- **`item-state`** `readItemState({ canceled, pendingChange, taskStates })` → `canceled`, `pending-change`, `done`
  (every task finished, canceled ones aside, at least one finished), `blocked` (a task blocked, none ready or started),
  `in-progress` (a task started, or one finished with others open), `waiting`. `ITEM_STATES`.
- **`approval-state`** `readApprovalState(facts)` → `draft`, `sent`, `approved`, `rejected`, `withdrawn`.
  `checkApprovalTransition(state, "send" | "approve" | "reject" | "withdraw")` → null or `approval-not-draft`,
  `approval-not-sent`, `approval-not-open`. `APPROVAL_STATES`, `APPROVAL_TRANSITIONS`.

### Dates

- **`workday`** `isWorkday(date, workdays)`, `addWorkdays(date, count, workdays)` (negative goes back),
  `subtractWorkdays(date, count, workdays)`, `nextWorkday(date, workdays)` (the date itself when it is one),
  `durationWorkdays(minutes)` (`ceil(minutes / 480)`, 0 for none), `WORKDAY_MINUTES`. An empty `workdays` throws
  `RangeError`.
- **`deadline-propagate`** `propagateDeadlines(tasks: DeadlineTask[], { workdays })` → `Map<taskId, date>`, absent when
  no deadline applies: the earliest of the task's own deadline, its job's, and for each dependent `D(dependent) −
duration(dependent)` workdays. A cycle is cut where it closes.

### Feed

- **`feed-order`**
  - `rankTask(task, { today, deadlineWindowDays })` → `FeedEntry` `{ task, priority, deadline, urgent, blockers }`:
    P = `jobPriority + taskPriority`; urgent when D is at most `deadlineWindowDays` away (overdue included).
  - `compareFeedTasks(a, b)`: started first, P descending, urgent first, D ascending (absent last), A ascending (accepted,
    else sent, else the job's creation), job number, item position (job tasks after), task position, id.
  - `orderTasks(tasks, options)` → `FeedEntry[]` in that order, over every task (the estimate's order).
  - `selectFeed(tasks, { accountId, roleIds, today, deadlineWindowDays, showUpcomingDays, filter? })` →
    `{ now, next, onHold, assignedToOthers }`. Assigned tasks are their assignees' alone (others with the Role get
    them in `assignedToOthers`, by job number and position); unassigned ones need one of the person's Roles and an
    accepted job, or a task type allowed before acceptance. Now: started, then ready. Next: blocked, and scheduled
    within `showUpcomingDays`, by the earliest date they could become ready (the latest of the available date and the
    blockers' expected dates; unknown last), then Now's keys. `filter`: `taskTypeIds`, `roleIds`, `jobIds`,
    `clientIds`, `from` (drops tasks whose deadline is before it), `to` (drops tasks available only after it).
  - `firstPriority(entries, jobPriority)` → the `task_priority` that puts a task first ("Put First").
  - Types `FeedTask`, `FeedEntry`, `Feed`, `FeedFilter`, `FeedOrderOptions`, `FeedSelectOptions`.

### Estimate

- **`job-estimate`** `estimateJobs(tasks: EstimateTask[], { today, workers, workdays, hours, deadlineWindowDays })` →
  `{ jobs: { jobId, finishOn, uncertain }[], tasks: Map<taskId, { startOn, finishOn }> }`. Tasks in the global order
  (dependencies first) go to the worker who finishes them first (their assignees, else anyone with one of the task
  type's Roles), filling each worker's workdays (the hours, absences aside), never before today, their dependencies'
  finish, their available date, their materials (`materialExpectedOn`: null arrived, a date, or `"unknown"`: 7 days
  and uncertain) and their appointment. A started task has half its duration left; a task nobody can do sits at its
  earliest workday and makes its job uncertain. Types `EstimateTask`, `Worker`, `WorkerAbsence`, `EstimateOptions`,
  `TaskEstimate`, `JobEstimate`, `Estimate`.

## License

Licença de Código Aberto Sharadox (Sharadox Open Source License), versão 0.3.0. See [LICENSE.md](LICENSE.md): the
[Portuguese text](source/license/portuguese.md) is the binding one, the [English translation](source/license/english.md)
is for convenience.
