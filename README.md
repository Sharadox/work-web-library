# @sharadox/work-web-library

Work for web applications: quotations, jobs, items, tasks and their dependencies, priorities, dates, holds, approvals,
change orders, time entries and each person's feed of tasks.

- **Generic:** any company that makes things to order configures it (its tax rates, task types and the Roles performing
  them, item types with base prices and their task templates, job-level tasks, numbering); nothing in it is about one
  company.
- **The Database rules:** Postgres tables built with `@sharadox/database-web-library`'s helpers: UUIDv7 ids, the audit
  columns on every table, one table per type (checked at commit), presence tables for optional values, facts named in
  the past tense (`quotation_sent`, `task_finished`) from which every state is computed, and triggers refusing
  impossible combinations.
- **No other domain library:** a job's client, a visit's address and a quotation's PDF are other libraries' rows
  (party-web-library, file-web-library), named by id only (`WORK_OUTSIDE_REFERENCES`); the application composing them
  adds the foreign keys.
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

The state, feed and estimate functions are pure (no database, no clock, no network), so the same functions serve pages,
API routes and the hourly jobs.

## Install

```sh
pnpm add @sharadox/work-web-library
pnpm add -D @electric-sql/pglite   # for createTestWorkDatabase in tests
```

## Configuration

Where the tables go and what they reference is given to `migrateWork`:

| Option         | Default                       | Meaning                                                                         |
| -------------- | ----------------------------- | ------------------------------------------------------------------------------- |
| `schema`       | `platform`                    | The schema of the tables (made when missing)                                    |
| `accountTable` | `account.account`             | The accounts' table: acceptances, approvals, assignees and staff members' links |
| `roleTable`    | `account.role`                | The Roles' table: who performs each task type                                   |
| `actorTable`   | `account.application_account` | Whoever acts, which the audit columns `created_by`… reference                   |

Give the same options every time: the migrations are checksummed. Who acts is the transaction setting
`<schema>.actor` (`select set_config('platform.actor', $1, true)`), read by the audit trigger; unset means a system job.
The functions run with the schema first in the connection's search path (`createDatabase({ schema: "platform" })`).

The functions take `WorkOptions` (`work/type`): the company's `currency`, whether its prices include tax
(`pricesIncludeTax`), its `timeZone`, `taxRounding` (`line` by default), and how job and quotation numbers are written
(`numbering`, each a `NumberFormat`: `{ prefix: "LPD-", yearly: true, digits: 4 }` → `LPD-2027-0001`, or
`{ prefix: "", yearly: true, digits: 1, separator: "/" }` → `2027/1` (the document numbers, one counter per kind and
year, restarting at 1), or `{ prefix: "", yearly: false, digits: 1 }` → `54`, continuing a count set with
`setSequence`). `nextNumber(transaction, kind, format, { timeZone, now })` takes the next of any kind
(`payment-request` too), counted in the `sequence` table so two at once never share one.

The pure functions take the company's settings with each call: `workdays` (`Weekday[]` from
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

## Tables

All in the schema given (`platform`), each with `id` (UUIDv7) and `created_at`, `created_by`, `last_updated_at`,
`last_updated_by`; foreign keys `ON DELETE CASCADE` unless marked **RESTRICT**. "(1)" is exactly one per thing, checked
at commit.

| Area          | Tables                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configuration | `tax_rate` (identifier, basis points); `task_type` with `task_type_role` (→ `roleTable`), `task_type_duration`, `task_type_visit`, `task_type_before_acceptance`, `task_type_labor`, `task_type_gate_delivery`; `item_type` (tax rate **RESTRICT**) with `item_type_base_price`, a unit (1: `item_type_unit_piece`, `_meter`, `_square_meter`) and a withdrawal case (1: `item_type_withdrawal_excluded`, `_service`, `_standard`); `task_template` and `task_template_dependency` (same item type, no loops); `job_task_template` with `_after_items`, `_optional`, `_dependency` (no loops); `terms_version` (immutable; its PDF a file id); `sequence` |
| Staff         | `staff_member` (a name kept for labor history), `staff_member_account` (→ `accountTable`), `staff_member_hourly_cost` (from a date)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Jobs          | `job` (client party id, number, title), `job_note`, `job_address`, `job_priority`, `job_start`, `job_deadline`, `job_finish_estimate_manual`, facts `job_canceled`, `job_delivered`, `job_closed`                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Items         | `item` (type **RESTRICT**, position, description, quantity `numeric(12,3)`), `item_price` (unit amount, tax rate), `item_price_manual`, `item_canceled`, `item_label` (8 Crockford base-32 characters); `discount` with a target (1: `discount_item`, `discount_job`) and a kind (1: `discount_percentage`, `discount_amount`)                                                                                                                                                                                                                                                                                                                            |
| Quotations    | `quotation` (version per job, number, valid until, net + tax = total), `quotation_tax` (per rate), `quotation_line` (the item frozen, **RESTRICT**) with its unit (1: `quotation_line_unit_piece`, `_meter`, `_square_meter`, written as the line is made), `quotation_line_discount`, `quotation_discount`, `quotation_file`, `quotation_terms`; facts `quotation_sent`, `quotation_viewed`, `quotation_accepted` (+ `_by`, `_account`, `_early_start`), `quotation_declined` (+ `_reason`), `quotation_withdrawn`, `quotation_expired`. One open sent quotation per job                                                                                 |
| Tasks         | `task` (task type **RESTRICT**, position) of an item or of the job (1: `task_item`, `task_job`), `task_after_items`, `task_note`, `task_template_origin`, `task_job_template_origin` (**RESTRICT**), `task_dependency` (same job, no loops), `task_priority`, `task_start`, `task_deadline`, `task_assignee`, `task_hold`, facts `task_started`, `task_finished`, `task_canceled`, `task_reopened`, and `task_open` (kept by triggers)                                                                                                                                                                                                                    |
| Approvals     | `approval` with `approval_description`, `approval_item`, a kind (1: `_material`, `_sample`, `_design`, `_change_order`), `approval_blocks_task`, facts `approval_sent`, `approval_approved` (+ `_by`, `_account`), `approval_rejected`, `approval_withdrawn`                                                                                                                                                                                                                                                                                                                                                                                              |
| Change orders | `change_order`, `change_order_approval`, `change_order_item_added`, `change_order_item_removed`, `change_order_price_changed`, `item_pending_change`, `change_order_applied` (nothing changes once applied) with the job's total kept before and after it (`change_order_applied_total_before`, `_after`)                                                                                                                                                                                                                                                                                                                                                 |
| Time          | `time_entry` (staff member **RESTRICT**), `time_entry_end`, `time_entry_running` (one per staff member; ending stops it), `time_entry_manual`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Deleting an Account deletes only its link rows (`quotation_accepted_account`, `approval_approved_account`,
`staff_member_account`, `task_assignee`); the proofs and the labor history keep their copies.

## API

Each export has its own entry point (`@sharadox/work-web-library/<name>`). Functions take a `Kysely<WorkDatabase>` and
throw `WorkRefusal` (with a `reason`) when they refuse; anything else thrown is a crash.

### Database

- **`work-migration`** `createWorkMigrations(options?)` → `Migration[]`; `WORK_MIGRATION_TABLE` (`work_migration`);
  `WORK_TABLES`; `WORK_OUTSIDE_REFERENCES` (`{ table, column, references, onDelete }`: `job.client_party_id` → `party`,
  `job_address.address_id` → `address`, `quotation_file.file_id` and `terms_version.file_id` → `file`, each
  `restrict`). Type `WorkMigrationOptions`.
- **`work-migrate`** `migrateWork(database, options?)` → names applied: creates the schema when missing and applies the
  migrations there, forward only, behind a lock, then puts the connection's search path back.
- **`work-database`** (types) `WorkDatabase` and each table's row type.
- **`test-work-database`** `createTestWorkDatabase()` → `{ database, close, createAccount, createRole, createActor,
deleteAccount }`: PGlite in memory with the tables in `platform` and stand-ins for `account.account`, `account.role`
  and `account.application_account`, for tests.

### Values

- **`work`** `EXAMPLE_WORK_OPTIONS`, `currentTime(options)`, `currentDay(options)` (today in the company's time zone), the text limits (`TITLE_MAXIMUM_LENGTH`…); types
  `WorkOptions`, `NumberFormat` in `work/type`.
- **`work-operation`** `declareOperation(operation)`; type `WorkOperation` (`{ name, way, description, input, output,
run(database, input, context) }`, zod schemas), `WorkOperationWay`.
- **`operation-context`** `createOperationContext(known?)` → `OperationContext` (`{ accountId, roleIds, person,
ipAddress, userAgent }`, nobody unless told), `requireCallerAccount(context)`, `requireCallerProof(context)` (refusal
  `caller-missing`); types in `operation-context/type`. **Who calls is never input:** an operation's `input` is what an
  agent or a browser sends, so an operation acting for the caller (`feed-read`, `task-first-put`,
  `time-entry-running-read`) or keeping a proof of them (`quotation-accept`, `approval-approve`) reads the Account,
  Roles, person, address and browser from the context the application fills from the session and the request.
- **`work-operation-create`** `createWorkOperations(options: WorkOperationsOptions)` → every operation below in one
  registry (the job, quotation, task, approval and time operations; no two share a name).
- **`money-read`** `readMoney(value, currency)`: an amount column as `Money`.
- **`work-refusal`** `WorkRefusal(reason, detail?)`, `isWorkRefusal`.
- **`number-next`** `nextNumber(database, kind, format, { timeZone, now })` → the next display number of a kind
  (`job`, `quotation`), counted per year when the format is yearly; `writeNumber(format, year, value)`.
- **`sequence-set`** `setSequence(database, { identifier, lastValue })`: where a count stands (`quotation` at 53).
  Refusal: `sequence-invalid`.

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
  withdraw from draft or sent: an expired one is no longer open, so a new version needs no withdrawal).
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

- **`feed-task-read`** `readFeedTasks(database, options: FeedOptions)` → `EstimateTask[]`: every open task
  (`task_open`) of jobs not canceled and items neither canceled nor pending a change, with its job's number, client,
  priority and times (accepted; the open quotation's sending; created), the Roles of its task type, assignees, state,
  priorities, D (`propagateDeadlines` with `task_type_duration`), available date, blockers, before-acceptance, the open
  tasks it waits for, its duration, its materials' expected day (from the material blockers) and outside date. Type
  `FeedOptions` (`TaskOptions` plus `workdays`, `hours`, `deadlineWindowDays`, `showUpcomingDays`).
- **`feed-read`** `readFeed(database, { accountId, roleIds, filter? }, options)` → `selectFeed`'s `Feed`. Type
  `FeedReadInput`. Benchmark: 2,004 open tasks and 50 accounts on PGlite, about 115 ms.
- **`work-estimate`** `estimateWork(database, { workers }, options)` → `estimateJobs`'s `Estimate` over the open
  tasks of accepted jobs (`job_finish_estimate_manual` is the platform's to show over it).

### Estimate

- **`job-estimate`** `estimateJobs(tasks: EstimateTask[], { today, workers, workdays, hours, deadlineWindowDays })` →
  `{ jobs: { jobId, finishOn, uncertain }[], tasks: Map<taskId, { startOn, finishOn }> }`. Tasks in the global order
  (dependencies first) go to the worker who finishes them first (their assignees, else anyone with one of the task
  type's Roles), filling each worker's workdays (the hours, absences aside), never before today, their dependencies'
  finish, their available date, their materials (`materialExpectedOn`: null arrived, a date, or `"unknown"`: 7 days
  and uncertain) and their appointment. A started task has half its duration left; a task nobody can do sits at its
  earliest workday and makes its job uncertain. Types `EstimateTask`, `Worker`, `WorkerAbsence`, `EstimateOptions`,
  `TaskEstimate`, `JobEstimate`, `Estimate`.

### Time

Staff members, time entries and labor cost. Times are `Date`s; days are `yyyy-mm-dd` in the company's time zone;
`options` is `WorkOptions` (only `currency`, `timeZone` and `now` are read).

- **`staff-member`** `normalizeStaffMemberName(name)` (trimmed, 1 to 200: `staff-member-name-invalid`),
  `STAFF_MEMBER_NAME_MAXIMUM_LENGTH`, `selectStaffMembers(database)`, `toStaffMember(row)`; types `StaffMember`
  (`{ id, name, accountId, createdAt }`), `HourlyCost` (`{ id, staffMemberId, amount: Money, effectiveFrom }`).
- **`staff-member-create`** `createStaffMember(database, { name, accountId? })` → id. The platform copies the
  Account's Name. Refusals: `staff-member-name-invalid`, `account-taken`.
- **`staff-member-update`** `updateStaffMember(database, { staffMemberId, name })` (the platform calls it whenever a
  linked Account's Name changes). Refusals: `staff-member-name-invalid`, `staff-member-missing`.
- **`staff-member-link`** `linkStaffMember(database, { staffMemberId, accountId })` (again: nothing changes).
  Refusals: `staff-member-missing`, `staff-member-linked`, `account-taken`.
- **`staff-member-unlink`** `unlinkStaffMember(database, staffMemberId)`, keeping the name and the time. Refusal:
  `staff-member-missing`.
- **`staff-member-read`** `readStaffMember(database, staffMemberId)` → `StaffMember` or null.
- **`staff-member-list`** `listStaffMembers(database)` → every one, by name.
- **`account-staff-member-read`** `readAccountStaffMember(database, accountId)` → the Account's `StaffMember` or null.
- **`hourly-cost-set`** `setHourlyCost(database, { staffMemberId, amount, effectiveFrom })`, replacing the one of that
  date. Refusals: `hourly-cost-invalid`, `date-invalid`, `staff-member-missing`.
- **`hourly-cost-list`** `listHourlyCosts(database, staffMemberId, { currency })` → `HourlyCost[]`, the oldest first.
- **`time-entry`** `selectTimeEntries(database)`, `toTimeEntry(row, now)`, `readTimeEntry(database, id, now)`,
  `isTaskClosed`, `lockStaffMember` (`staff-member-missing`), `lockTask` (`task-missing`),
  `checkManualTime(startedAt, minutes, now)`, `TIME_ENTRY_START`, `TIME_ENTRY_MINUTES_MAXIMUM` (1440); types
  `TimeEntry` (`{ id, taskId, jobId, staffMemberId, staffMemberName, startedAt, endedAt, minutes, running, manual,
labor }`: minutes rounded, up to now while running) and `TimeEntryFilter`.
- **`time-entry-start`** `startTimeEntry(database, { taskId, staffMemberId }, options)` → id. Refusals:
  `staff-member-missing`, `task-missing`, `task-closed` (finished or canceled), `time-entry-running` (one per person).
- **`time-entry-stop`** `stopTimeEntry(database, { staffMemberId }, options)` → the ended `TimeEntry`. Refusals:
  `staff-member-missing`, `time-entry-not-running`.
- **`time-entry-create`** `createManualTimeEntry(database, { taskId, staffMemberId, startedAt, minutes }, options)` →
  id, on any task (finished ones too). Refusals: `time-entry-start-invalid`, `time-entry-minutes-invalid` (whole, 1 to
  1440), `time-entry-future` (ending after now), `staff-member-missing`, `task-missing`.
- **`time-entry-update`** `updateTimeEntry(database, { timeEntryId, startedAt?, minutes?, endedAt? }, options)`: a
  typed-in entry's start and minutes, a timed one's end. Refusals: `time-entry-missing`, `time-entry-running`,
  `time-entry-manual`, `time-entry-not-manual`, `time-entry-end-invalid`, `time-entry-future`, and those of creating.
- **`time-entry-delete`** `deleteTimeEntry(database, timeEntryId)`. Refusal: `time-entry-missing`.
- **`time-entry-list`** `listTimeEntries(database, { taskId?, jobId?, staffMemberId?, from?, to? }, options)` →
  `TimeEntry[]`, the latest start first. Refusals: `date-invalid`, `date-range-invalid`.
- **`running-time-entry-read`** `readRunningTimeEntry(database, staffMemberId, options)` → the timer bar's entry or
  null.
- **`time-cost`** `costTime(database, entries, options)` → `TimeCostLine[]` (`{ staffMemberId, staffMemberName,
minutes, cost, uncostedMinutes }`, by name): each entry at the hourly cost effective on its day (the latest
  `effective_from` on or before it); none known counts in `uncostedMinutes`; each line rounded once, half up. Types
  `TimeCostLine`, `JobLabor`, `TimeReport`, `TimeReportLine`.
- **`job-labor-read`** `readJobLabor(database, jobId, options)` → `JobLabor` (`{ jobId, staffMembers, minutes, cost,
uncostedMinutes }`): the time on the job's tasks whose task type has `task_type_labor`, for Profit per Job. Refusal:
  `job-missing`.
- **`time-by-person-read`** `readTimeByPerson(database, { from, to }, options)` → `TimeReport` (each person's
  minutes, `laborMinutes`, `cost`, `laborCost` and `uncostedMinutes`, and the totals; an entry counts whole on the day
  it starts). Refusals: `date-invalid`, `date-range-invalid`.

**The one rule for time and its cost**, in every report (Time per Person, Profit per Job's labor, a job's labor):

- **Minutes** are the sum of the time entries' minutes (a running one up to now); **labor minutes** the part on
  tasks whose task type counts as labor (`task_type_labor`; the time spent ordering materials, for example, isn't).
- **Cost** is each entry's minutes × the hourly cost effective on the entry's day, summed exactly per person and
  divided by 60 once, rounded once (half up) per person (`costTime`); minutes on a day before any hourly cost count in
  `uncostedMinutes` and add nothing.
- Time per Person's `cost` is what every minute cost; its `laborCost` is the labor minutes' cost by the same rule, the
  labor Profit per Job counts (`readJobLabor` runs the same `costTime` on the job's labor entries). A person with time
  only on tasks that aren't labor has a cost but no labor minutes and no labor cost.
- **`time-operation`** `createTimeOperations(options)` → `time-entry-start` (create), `time-entry-stop` (write),
  `time-entry-create` (create), `time-entry-update` (write), `time-entry-delete` (delete), `time-entry-list` (read; at
  least one filter), `time-entry-running-read` (read: the caller's own timer bar, the Account from the trusted context), `staff-list`, `staff-read` (with its hourly costs) (read), `staff-create`, `staff-update`,
  `staff-link`, `staff-unlink`, `staff-hourly-cost-set` (write), `report-time-read`, `job-labor-read` (read).

### Configuration

- **`work-configuration-write`** `writeWorkConfiguration(database, configuration: WorkConfiguration, { roleIds })` →
  `{ kept: { table, identifier }[] }`: syncs the company's declared tax rates, task types (their Roles named through
  `roleIds`, duration, visit, before-acceptance, labor and delivery-gate marks), item types (base price, unit, tax
  rate, or `defaultTaxRate`, withdrawal case, task templates in order with their `after` dependencies) and job-level
  tasks (`after: "items-done"` or other job tasks, optional), all or nothing, adding and updating by identifier (a
  template by its key). What is left out is deleted unless other rows still need it (items of a type, tasks made
  from a template, rows naming a tax rate or task type): those come back in `kept` (a template as `item-type/key`) for
  the platform to mark retired. A changed base price (or tax rate) is copied to every item of the type without
  `item_price_manual`, not canceled, on a job neither canceled nor with an open or accepted quotation. Refusals:
  `identifier-invalid`, `identifier-duplicate`, `tax-rate-invalid`, `duration-invalid`, `price-invalid`,
  `role-unknown`, `task-type-unknown`, `tax-rate-unknown`, `template-unknown`, `template-loop`. `UNIT_TABLES`,
  `WITHDRAWAL_TABLES`, `TASK_TYPE_MARKS`. Types in `work-configuration-write/type`: `WorkConfiguration`,
  `TaxRateConfiguration`, `TaskTypeConfiguration`, `ItemTypeConfiguration`, `TaskTemplateConfiguration`,
  `JobTaskConfiguration`, `ItemUnit` (`unit`, `meter`, `square-meter`), `ItemWithdrawal`
  (`excluded-personalized`, `service`, `standard`), `KeptRow`, `WorkConfigurationWritten`.
- **`work-configuration-read`** `readWorkConfiguration(database, { currency, roleIds? })` → `WorkConfiguration`:
  every row as it stands (kept ones too), lists in the order made, templates in their positions, each item type's
  tax rate named, flags only when set, Roles named through `roleIds` (in alphabetical order; an unnamed id stays an
  id), base prices in `currency`.
- **`work-configuration-example`** `EXAMPLE_WORK_CONFIGURATION`: two tax rates, three task types (Roles `workshop`,
  `installer`), a curtain with a base price and three ordered tasks, a service, two job tasks; for tests.
- **`terms-version-create`** `createTermsVersion(database, { identifier, localeIdentifier, sha256, fileId })` → id: a
  quotation terms PDF per language, never changed. Refusals: `terms-version-taken`, `terms-version-invalid`. Types
  `TermsVersionInput`, `TermsVersion`.
- **`terms-version-list`** `listTermsVersions(database, { localeIdentifier? })` → `TermsVersion[]`, oldest first.

### Jobs

Changes to a job lock its row for the transaction; changes refuse `job-missing`, `job-canceled` and `job-closed`
unless said otherwise. Dates are `yyyy-mm-dd`.

- **`job-create`** `createJob(database, { clientPartyId, title, addressId?, note?, priority?, startOn?, deadlineOn? },
options: WorkOptions)` → `{ jobId, number }` (the next `job` number of `options.numbering.job`). Refusals:
  `title-invalid`, `note-invalid`, `priority-invalid`, `date-invalid`. Type `JobCreateInput`.
- **`job-read`** `readJob(database, jobId, options)` → `Job | null`: the summary (state from `readJobState` on today in
  the company's time zone), address, cancel reason, notes, job discounts, counts (`items` not canceled, `tasks`,
  `openTasks`, `quotations`).
- **`job-list`** `listJobs(database, { state?, clientPartyId?, search?, cursor?, limit? }, options)` →
  `Page<JobSummary>`, newest first (`readPage`); `search` matches every word in the number or title. Type
  `JobListInput`.
- **`job-select`** `selectJobs(database)`, `toJobSummary(row, today)`, `jobStateExpression(today)` (the job state
  rules in SQL, for filters); types `JobSummary`, `Job`, `WorkNote`, `Discount` in `job-select/type`.
- **`job-update`** `updateJob(database, { jobId, title?, addressId? })` (null removes the address). Refusal:
  `title-invalid`.
- **`job-note-add`** `addJobNote(database, { jobId, text })` → note id, whatever the job's state. Refusals:
  `note-invalid`, `job-missing`. **`job-note-delete`** `deleteJobNote(database, { jobId, noteId })`. Refusal:
  `note-missing`.
- **`job-priority-set`** `setJobPriority(database, { jobId, priority })`; **`job-start-set`**
  `setJobStart(database, { jobId, startOn })`; **`job-deadline-set`** `setJobDeadline(database, { jobId, deadlineOn })`;
  **`job-finish-estimate-set`** `setJobFinishEstimate(database, { jobId, finishOn })`: null removes each. Refusals:
  `priority-invalid`, `date-invalid`. All through **`job-value-set`** `setJobValue(database, jobId, { table, column,
value })`.
- **`job-cancel`** `cancelJob(database, { jobId, reason })`: writes `job_canceled` and, in the same transaction,
  `task_canceled` for its open tasks, `approval_withdrawn` for its draft or sent approvals and `quotation_withdrawn`
  for its draft or sent quotations. Refusals: `reason-invalid`, `job-delivered`.
- **`job-delete`** `deleteJob(database, jobId)`: a job never quoted, with everything it holds. Refusals: `job-missing`,
  `job-quoted`, `job-in-use` (another library's rows name it).
- **`job-deliver`** `deliverJob(database, jobId)`: by hand. Refusals: `job-delivered`, `job-not-accepted`,
  `job-tasks-open` (detail `taskIds`).
- **`job-close`** `closeJob(database, jobId)`. Refusal: `job-not-delivered`.
- **`job-lock`** `lockJob(database, jobId, { open? })` → `LockedJob` (`canceled`, `closed`, `delivered`, `accepted`,
  `quoted`).

### Items and discounts

Changing an item refuses `item-missing`, `job-canceled`, `job-closed`, `item-canceled` and `item-accepted` (its job's
quotation is accepted: a change order changes it; an item a change order adds, `item_pending_change`, may change
until approved). Amounts are integer minor units; totals are computed elsewhere.

- **`item-create`** `createItem(database, { jobId, itemType, description, quantity })` → `{ itemId, labelCode }`:
  after the job's other items, its price copied from the type's base price and tax rate when it has one, a new label
  code (8 Crockford base-32 characters, drawn again on a collision). Refusals: `item-type-unknown`,
  `description-invalid`, `quantity-invalid` (above 0, at most 999,999,999, 3 decimals), `job-missing`,
  `job-canceled`, `job-closed`. `createLabelCode()`, `LABEL_ALPHABET`.
- **`item-read`** `readItem(database, itemId, currency)` → `Item | null`; **`item-list`** `listItems(database, jobId,
currency)` → `Item[]` in order (canceled ones marked); **`item-label-read`** `readItemByLabel(database, code,
currency)` → `Item | null`, and `normalizeLabelCode(code)` (upper case, no spaces or hyphens, O as 0, I and L as 1).
  Type `Item` in `item-select/type`, read by **`item-select`** `readItems(database, where, currency)`.
- **`item-update`** `updateItem(database, { itemId, description?, quantity? })`.
- **`item-price-set`** `setItemPrice(database, { itemId, unitAmount })`: writes `item_price_manual`. Refusal:
  `price-invalid`.
- **`item-price-reset`** `resetItemPrice(database, itemId)`: deletes `item_price_manual` and copies the base price
  again (no price when the type has none).
- **`item-cancel`** `cancelItem(database, itemId)`.
- **`item-base-price-copy`** `copyBasePrice(database, { itemId } | { itemTypeId })`.
- **`item-lock`** `lockItem(database, itemId)` → `{ id, jobId, itemTypeId }`.
- **`discount-create`** `createDiscount(database, { itemId | jobId, description, basisPoints | amount })` → id.
  Refusals: `discount-invalid` (not exactly one target and one value; basis points 1–10,000, an amount above 0),
  `description-invalid`, `item-missing`, `job-missing`, `job-accepted` (a job discount once accepted) and the item
  refusals. Types `DiscountCreateInput`, `DiscountValue`.
- **`discount-update`** `updateDiscount(database, { discountId, description?, basisPoints?, amount? })` (a value given
  replaces the other kind); **`discount-delete`** `deleteDiscount(database, discountId)`. Refusal:
  `discount-missing`, and those of its item or job.
- **`discount-select`** `readDiscounts(database, "item" | "job", ids, currency)` → `Map<id, Discount[]>`.
- **`discount-lock`**, **`discount-value-write`**: the checks and writes the discount functions share.

### Shared checks

- **`value-check`** `checkText(value, maximum, reason)`, `checkDate(value)` (`date-invalid`), `checkPriority(value)`
  (`priority-invalid`), `checkAmount(value, reason, minimum?)`, `checkQuantity(value)` (`quantity-invalid`),
  `IDENTIFIER_PATTERN`: the one module for typed texts, dates and priorities, used by every function.
- **`test-job-fixture`** the shared test fixtures, rows written directly: `addTestTaxRate(database, basisPoints?)`,
  `addTestItemType(database, { taxRateId, unit?, withdrawal?, basePrice? })`, `addTestDiscount(database, discount,
{ item_id } | { job_id })`, `addTestQuotation(database, jobId, facts)`, `addTestTask(database, { jobId } | { itemId },
taskTypeId, facts)`, `addTestApproval(database, jobId, { sent?, approved? })`; `createTestQuotationJob` and
  `createTestApprovalJob` are made from them.

### Job operations

- **`job-operation`** `createJobOperations(options: JobOperationOptions)` (`WorkOptions` and `roleIds`) → the
  operations, each `{ name, way, description, input, output, run }`:

| Operation          | Way    | Operation              | Way    |
| ------------------ | ------ | ---------------------- | ------ |
| `job-list`         | read   | `item-list`            | read   |
| `job-read`         | read   | `item-read`            | read   |
| `job-create`       | create | `item-create`          | create |
| `job-update`       | write  | `item-update`          | write  |
| `job-cancel`       | write  | `item-price-set`       | write  |
| `job-delete`       | delete | `item-price-reset`     | write  |
| `job-priority-set` | write  | `item-cancel`          | write  |
| `job-start-set`    | write  | `item-label-read`      | read   |
| `job-deadline-set` | write  | `discount-create`      | create |
| `job-estimate-set` | write  | `discount-update`      | write  |
| `job-note-add`     | write  | `discount-delete`      | delete |
| `job-note-delete`  | write  | `configuration-read`   | read   |
|                    |        | `configuration-update` | write  |

`configuration-update` takes any of the sections (`taxRates`, `defaultTaxRate`, `taskTypes`, `itemTypes`,
`jobTasks`), keeps the others as read, and answers `{ kept }`.

### Totals and quotations

Amounts are money-web-library's `Money` (integer minor units in `options.currency`); the arithmetic is its
`calculateTotals` and `applyDiscounts`. Every function changing several rows runs in one transaction (joining the
caller's), checks the quotation's transition with `checkQuotationTransition`, and turns the tables' own refusals into a
`WorkRefusal` with `databaseErrorCode` in its detail. Rendering, storing and emailing the PDF are the application's.

- **`job-total-calculate`** `calculateJobTotals(database, jobId, options)` → `JobTotals`: the active items (neither
  `item_canceled` nor `item_pending_change`) in position order, each `{ itemId, position, description, quantity,
taxBasisPoints, unitAmount, amount, discounts, discount, jobDiscount, net, tax, total }`, the job's `discounts`
  (`{ discountId, description, basisPoints | null, amount }`, percentages then amounts, in the order made), the
  totals and `taxes` per rate (highest first). Prices with or without tax and `taxRounding` from the options.
  Refusals: `job-missing`, `item-unpriced` (detail `itemId`).
- **`quotation-freeze`** `freezeQuotation(database, { jobId, validityDays, termsVersionId? }, options)` →
  `{ quotationId, version, number, validUntil }`: a draft, the job's next version, its number from
  `nextNumber(…, "quotation", options.numbering.quotation)`, valid until today + `validityDays` in the company's time
  zone, with its frozen `quotation_line`s, `quotation_line_discount`s, `quotation_discount`s, `quotation_tax` per rate
  and `quotation_terms`. Refusals: `validity-invalid` (0–3650 whole days), `job-missing`, `job-canceled`,
  `job-accepted` (an accepted job changes through change orders), `item-unpriced`, `job-empty`, `terms-missing`,
  `quotation-number-taken`.
- **`quotation-file-attach`** `attachQuotationFile(database, { quotationId, fileId, sha256 })`: the rendered PDF of a
  draft. Refusals: `quotation-missing`, `quotation-not-draft`, `quotation-file-attached`, `file-invalid`.
- **`quotation-send`** `sendQuotation(database, quotationId, options)` → `{ withdrawnQuotationId }`: writes
  `quotation_sent` and, in the same transaction, `quotation_withdrawn` for the job's open sent one. Refusals:
  `quotation-missing`, `quotation-not-draft`, `job-canceled`, `job-accepted`, `quotation-expired` (its day already
  passed), `quotation-open-exists`.
- **`quotation-view-record`** `recordQuotationView(database, { quotationId, ipHash })`: one `quotation_viewed` each
  time the client opens it. Refusals: `quotation-missing`, `quotation-not-sent` (a draft), `ip-hash-invalid`.
- **`quotation-accept`** `acceptQuotation(database, { quotationId, accountId, person: { name, identifier, email },
typedName, ipAddress, userAgent, earlyStart }, options)` → `{ quotationId, jobId, taskIds }`: only a sent one until
  the end of `valid_until` in the company's time zone; stores the proof (`quotation_accepted` with the terms' and PDF's
  SHA-256, `quotation_accepted_by`, `quotation_accepted_account`, `quotation_accepted_early_start`), makes the job's
  tasks (`createJobTasks`, optional ones aside), then calls `options.onAccepted?.(transaction, accepted)` in the same
  transaction (payment requests, commissions, optional tasks; its throw undoes it all).
  Refusals: `quotation-missing`, `quotation-expired`, `quotation-not-sent`, `job-canceled`, `quotation-incomplete`
  (no PDF or no terms), `acceptance-invalid`, `account-missing`. Types `QuotationAcceptInput`,
  `QuotationAcceptOptions`, `QuotationAccepted`.
- **`quotation-decline`** `declineQuotation(database, { quotationId, reasonText? })`. Refusals: `quotation-missing`,
  `quotation-not-sent`, `reason-invalid`.
- **`quotation-withdraw`** `withdrawQuotation(database, quotationId)`. Refusals: `quotation-missing`,
  `quotation-not-open`.
- **`quotation-expire`** `expireQuotations(database, options)` → the ids expired: the hourly job, every sent
  quotation past its day gets `quotation_expired`.
- **`quotation-extend`** `extendQuotation(database, { quotationId, validUntil }, options)`: deletes
  `quotation_expired` and moves `valid_until`. Refusals: `quotation-missing`, `quotation-not-expired`,
  `date-invalid`, `valid-until-invalid` (before today), `job-canceled`, `job-accepted`, `quotation-open-exists`.
- **`quotation-read`** `readQuotation(database, quotationId, options)` → `Quotation | null`: lines (with their own
  discounts and the `unit` frozen with them), discounts, `taxes`, totals, `state`, `file`, `terms`, `facts` (`sentAt`,
  `acceptedAt`, `declinedAt`, `withdrawnAt`, `expiredAt`), `declineReason`, `viewedCount`, `lastViewedAt` and the
  `acceptance` proof (`accountId` null once the Account is gone).
- **`quotation-list`** `listQuotations(database, { jobId?, clientPartyId?, cursor?, limit? }, options)` →
  `Page<QuotationSummary>` (`{ id, jobId, clientPartyId, version, number, validUntil, state, total, createdAt }`),
  newest first.
- **`quotation-operation`** `createQuotationOperations(options)` → `job-total-read`, `quotation-list`,
  `quotation-read`, `quotation-view-record` (way read), `quotation-freeze` (create), `quotation-file-attach`,
  `quotation-send`, `quotation-withdraw`, `quotation-extend`, `quotation-accept`, `quotation-decline` (write).
  `quotation-accept` takes `{ quotationId, typedName, earlyStart }`; the Account, person, address and browser come
  from the trusted context (`requireCallerProof`). Type
  `QuotationOperationOptions` (`WorkOptions` and `onAccepted`).
- Helpers: **`quotation-find`** `findQuotation(database, quotationId, { lock? })` → `{ id, jobId, version, number,
validUntil, state }` (refusal `quotation-missing`), `selectQuotationFacts()`; **`quotation-fact-check`**
  `checkQuotationFacts(transaction)` (runs the deferred fact checks now); **`quotation-job-check`**
  `checkQuotationJob(database, jobId)` (refusals `job-canceled`, `job-accepted`); **`work-error-translate`**
  `translateDatabaseErrors(work, { [code]: reason })`.
- Tests: **`test-quotation-job`** `createTestQuotationJob(database, { items, discounts?, clientPartyId?, canceled? })`,
  **`test-quotation`** `createTestQuotation(database, options, { validityDays?, terms?, file?, sent?, jobId? })`,
  **`test-terms-version`** `createTestTermsVersion(database)`.

### Tasks

Functions taking `TaskOptions` (`task-state-read/type`: `WorkOptions` plus `readOutsideBlockers?(database, taskIds)` →
`Map<taskId, Blocker[]>`, the platform's material, payment and appointment blockers, merged after the work's own, and
`readOutsideDates?(database, taskIds)` → `Map<taskId, date>`, an appointment's day) read states with today in the
company's time zone. Transitions lock the task, check `checkTaskTransition` and refuse with its identifier.

- **`item-task-create`** `createItemTasks(database, itemId)` → task ids: the item type's `task_template`s with their
  positions, `task_template_origin` and dependencies, in one transaction; `[]` when the item has tasks already.
  Refusal: `item-missing`.
- **`job-task-create`** `createJobTasks(database, jobId, { optionalKeys? })` → the new task ids: every active item's
  tasks, then the `job_task_template`s (optional ones only when their key is in `optionalKeys`) with
  `task_job_template_origin`, `task_after_items` and their dependencies; a template already used for the job makes
  nothing again, so a change order or a later optional task calls it again. Refusal: `job-missing`. Type
  `JobTaskCreateOptions`.
- **`task-blocker-read`** `readTaskBlockers(database, taskIds)` → `Map<taskId, Blocker[]>`: `dependency` (a required
  task neither finished nor canceled; a task after the items waits for every open task of the active items) and
  `approval` (an `approval_blocks_task` neither approved nor withdrawn).
- **`task-state-read`** `readTaskStates(database, taskIds, options)` → `Map<taskId, { state, blockers, availableOn }>`
  (available: the latest of `job_start`, `task_start` and the outside date); `readAllTaskBlockers(database, taskIds,
readOutsideBlockers?)`, `readOutsideTaskDates(database, taskIds, readOutsideDates?)`. Types `TaskOptions`,
  `TaskStatus`, `OutsideBlockersRead`, `OutsideDatesRead`.
- **`task-create`** `createTask(database, { itemId?, jobId?,
taskTypeId, position?, note? })` → task id (after the last of its item's or job's tasks when no position).
  Refusals: `task-target-invalid`, `item-missing`, `job-missing`, `item-canceled`, `job-canceled`,
  `task-type-missing`, `position-invalid`, `note-invalid`.
- **`task-read`** `readTask(database, taskId, options)` → `TaskDetail | null`: the summary, `templateId`,
  `jobTemplateId`, `notes`, `started`, `finished`, `canceled` (`{ at, by }`), `hold` (`{ at, by, reason }`),
  `reopened`.
- **`task-list`** `listTasks(database, { jobId } | { itemId }, options)` → `TaskSummary[]` (the items' tasks in the
  items' order, then the job's; whole, not paged). Refusals: `task-target-invalid`, `job-missing`, `item-missing`.
- **`task-summary-read`** `readTaskSummaries(database, taskIds, options)` → `TaskSummary[]` in the order given.
- **`task-note-add`** `addTaskNote(database, { taskId, text })` → note id. Refusals: `note-invalid`, `task-missing`.
- **`task-start`** `startTask(database, { taskId, accountId? }, options)` (given the caller's Account, also starts
  their timer: `startTaskTimer`); **`task-finish`** `finishTask(…)` → `{ jobDelivered }`
  (from ready it writes `task_started` too); **`task-hold`** `holdTask(database, { taskId, reason }, options)` (stops
  the timers running on it); **`task-resume`** `resumeTask(database, { taskId, accountId? }, options)` (a started task
  gets the caller's timer again); **`task-reopen`** `reopenTask(database, { taskId, reason }, options)` (deletes
  `task_finished` and writes `task_reopened` in one transaction; a delivered job stays delivered); **`task-cancel`**
  `cancelTask(…)` → `{ jobDelivered }` (deletes a hold). Refusals: `task-missing`, `reason-invalid`, and
  `checkTaskTransition`'s (`task-blocked`, `task-scheduled`, `task-started`, `task-on-hold`, `task-finished`,
  `task-canceled`, `task-not-on-hold`, `task-not-finished`).
- **`task-timer-start`** `startTaskTimer(transaction, { taskId, accountId }, options)`: inside a start or resume, a
  running time entry on the task for the staff member linked to the Account (their timer on another task stops; none
  without a linked staff member), so the Time per Person and profit reports count the work. The `task-start` and
  `task-resume` operations pass the caller's Account from the trusted context.
- **`job-complete-deliver`** `deliverCompleteJob(database, jobId)` → whether it wrote `job_delivered`: an accepted job,
  neither canceled nor delivered, whose job-level tasks (canceled aside) are all finished, or, with none, whose active
  items (at least one) are all done. Finishing and canceling call it in their transaction.
- **`task-assign`** `assignTask(database, { taskId, accountId })` (once; refusals `task-missing`, `task-closed`,
  `account-missing`); **`task-unassign`** `unassignTask(database, { taskId, accountId })` (`task-missing`).
- **`task-priority-set`** `setTaskPriority(database, { taskId, value: number | null })` (`priority-invalid`,
  `task-missing`); **`task-first-put`** `putTaskFirst(database, { taskId, accountId, roleIds }, options)` → the
  `task_priority` set: one above the highest P of the other tasks in the person's feed (`firstPriority`).
- **`task-start-set`** `setTaskStart(database, { taskId, startsOn: date | null })`; **`task-deadline-set`**
  `setTaskDeadline(database, { taskId, dueOn: date | null })` (`date-invalid`, `task-missing`).
- **`task-dependency-add`** `addTaskDependency(database, { taskId, requiredTaskId })` (once; refusals
  `task-missing`, `dependency-loop`, `dependency-other-job`); **`task-dependency-remove`**
  `removeTaskDependency(database, { taskId, requiredTaskId })` (`task-missing`).
- **`task-require`** `requireTask(database, taskId, { lock? })` → `{ jobId }` (`task-missing`); **`task-transition-run`**
  `runTaskTransition(database, taskId, transition, options, write)`; **`task-cancel-write`**
  `writeTaskCancel(transaction, taskIds)` (the holds deleted, `task_canceled` for the open ones: `cancelTask` and
  `applyChangeOrder` share it).
- **`task`** (types) `TaskSummary` (`id`, `jobId`, `itemId`, `taskTypeId`, `position`, `afterItems`, `state`,
  `blockers`, `availableOn`, `startOn`, `deadline`, `priority`, `assigneeIds`, `requiredTaskIds`, `createdAt`),
  `TaskDetail`, `TaskFact`, `TaskNote`, `TaskTarget`.
- **`task-operation`** `createTaskOperations({ ...feedOptions, readWorkers })` → `task-list`, `task-read`
  (`task-missing`), `task-create` (create), `task-update` (a note), `task-start`, `task-finish`, `task-hold`,
  `task-resume`, `task-reopen`, `task-cancel`, `task-assign`, `task-unassign`, `task-priority-set`, `task-first-put`,
  `task-start-set`, `task-deadline-set`, `task-dependency-add`, `task-dependency-remove` (write), `feed-read` and
  `feed-estimate-read` (read). `feed-read` (`{ filter? }`) and `task-first-put` (`{ taskId }`) act for the caller,
  whose Account and Roles come from the trusted context. Type `TaskOperationOptions` (`readWorkers(database)` → `Worker[]`).

### Approvals and change orders

The client approves materials, samples, designs and the changes after acceptance (change orders). Each function runs
in one transaction (joining the caller's), locks the approval it answers, checks the transition with
`checkApprovalTransition`, and turns the triggers' same-job refusals (`23514`) into `WorkRefusal`s.

- **`approval`** `APPROVAL_KINDS` (`material`, `sample`, `design`, `change-order`), `APPROVAL_KIND_TABLES`,
  `APPROVAL_COMMENT_MAXIMUM_LENGTH` (typed texts are checked with `value-check`'s `checkText`). Types in `approval/type`:
  `ApprovalKind`, `ApprovalCreate`, `ApprovalUpdate`, `ApprovalApprove`, `ApprovalPerson`, `ApprovalReject`,
  `Approval`, `ApprovalProof`, `ApprovalSummary`, `ApprovalListInput`.
- **`approval-create`** `createApproval(database, { jobId, title, description?, kind, itemIds?, blockedTaskIds? })` →
  the approval's id, a draft. Refusals: `job-missing`, `approval-title-invalid` (1 to 200 characters),
  `approval-description-invalid` (up to 10,000), `item-not-in-job`, `task-not-in-job`.
- **`approval-update`** `updateApproval(database, { approvalId, title?, description?, itemIds?, blockedTaskIds? })`:
  only a draft; each value given replaces the old one (null removes the description). Refusals: `approval-missing`,
  `approval-not-draft`, and those of `createApproval`.
- **`approval-send`** `sendApproval(database, approvalId)` (`approval_sent`). Refusals: `approval-missing`,
  `approval-not-draft`.
- **`approval-approve`** `approveApproval(database, { approvalId, accountId, person: { name, identifier, email },
ipAddress, userAgent }, options)`: the proof (`approval_approved`, `approval_approved_by`,
  `approval_approved_account`; the user agent cut to 1000 characters); a change order's approval applies the change
  order in the same transaction (`applyChangeOrder` with `options`). Refusals: `approval-missing`,
  `approval-not-sent`, `approval-person-invalid`, `approval-proof-invalid`, and for a change order `job-canceled`.
- **`approval-reject`** `rejectApproval(database, { approvalId, comment })` (`approval_rejected`). Refusals:
  `approval-missing`, `approval-not-sent`, `approval-comment-invalid` (1 to 2000 characters).
- **`approval-withdraw`** `withdrawApproval(database, approvalId)` from draft or sent (`approval_withdrawn`). Refusals:
  `approval-missing`, `approval-not-open`. Rejecting or withdrawing a change order's approval deletes the items it
  would have added.
- **`approval-read`** `readApproval(database, approvalId)` → `Approval | null`: kind, state, description, items, blocked
  tasks, change order, `createdAt`, `sentAt`, `approvedAt`, `rejectedAt`, `withdrawnAt`, the proof (`approved`, its
  `accountId` null once the Account is deleted) and the comment (`rejected`).
- **`approval-list`** `listApprovals(database, { jobId, state? })` → `ApprovalSummary[]`, oldest first (not paged: a
  job has a handful).
- **`approval-select`** `selectApprovals(database)`, `toApprovalSummary(row)`; **`approval-lock`**
  `lockApproval(transaction, approvalId)` → the summary, its row locked (`approval-missing`); **`approval-link-write`**
  `writeApprovalLinks(transaction, approvalId, { itemIds?, blockedTaskIds? })`.
- **`change-order-create`** `createChangeOrder(database, { jobId, title?, addItems?: { itemTypeId, description,
quantity, unitAmount? }[], removeItemIds?, priceChanges?: { itemId, unitAmount }[] })` → `{ changeOrderId, number,
approvalId }`: the job's next number, a draft approval of kind `change-order` (titled `title`, else the job's
  title), the added items waiting for it (`item_pending_change`, priced at the item type's base price, or the given
  amount with `item_price_manual`, at the type's tax rate), the removals and the price changes (`unit_amount_before`
  from the current price, 0 when none). Refusals: `job-missing`, `job-not-accepted`, `job-canceled`,
  `approval-title-invalid`, `change-order-empty`, `change-order-conflict` (an item removed and repriced, or repriced
  twice), `item-description-invalid`, `item-quantity-invalid` (above 0, at most three decimals),
  `item-amount-invalid`, `item-type-missing`, `item-price-missing` (no base price and no amount), `item-not-in-job`,
  `item-not-active` (canceled, or itself pending).
- **`change-order-update`** `updateChangeOrder(database, { changeOrderId, title?, addItems?, removeItemIds?,
priceChanges? })`: while its approval is a draft; each list given replaces the old one. Refusals:
  `change-order-missing`, `approval-not-draft`, and those of `createChangeOrder`.
- **`change-order-send`** `sendChangeOrder(database, changeOrderId)`: sends its approval. Refusals:
  `change-order-missing`, `approval-not-draft`.
- **`change-order-read`** `readChangeOrder(database, changeOrderId, options)` → `ChangeOrder | null`: number,
  approval, title, state, `applied`, `addedItems`, `removedItems`, `repricedItems` (each line's quantity × unit
  amount as `Money`), and `totalBefore`, `totalAfter`, `difference`: the job's exact totals (`calculateJobTotals`,
  discounts and tax included) without and with it: today's and with its items written inside a savepoint rolled back
  at once while it isn't applied, else those kept when it was applied; null while an active item has no price.
- **`change-order-apply`** `applyChangeOrder(transaction, changeOrderId, options)` → `{ changeOrderId, jobId,
addedItemIds, removedItemIds, createdTaskIds, jobDelivered }`: writes the items' changes
  (`writeChangeOrderItems`), cancels the removed items' open tasks as canceling a task does (`writeTaskCancel`), makes
  the added items' tasks (`createItemTasks`), writes `change_order_applied` with the job's total before and after
  (`change_order_applied_total_before`, `_after`), delivers the job when nothing is left (`deliverCompleteJob`), then
  calls `options.onApplied?.(transaction, applied)` in the same transaction (payment requests, commissions). Options:
  `currency`, `pricesIncludeTax`, `taxRounding`, `onApplied`. Refusals: `change-order-missing`, `change-order-applied`.
- **`change-order-item-write`** `writeChangeOrderItems(transaction, changeOrderId)` → `{ addedItemIds,
removedItemIds }`: the items' side of applying; **`job-total-read`** `readJobTotal(database, jobId, options)` → the
  job's total, or null while an item has no price.
- **`change-order-write`** `checkChangeOrderChanges(changes)`, `writeChangeOrderChanges(transaction, { changeOrderId,
jobId }, checked)` (an added item without an amount gets its type's base price with `copyBasePrice`);
  **`change-order-find`** `findChangeOrder(database, changeOrderId)`; **`change-order-pending-delete`** `deletePendingItems(transaction,
changeOrderId)`. Types in `change-order/type`: `ChangeOrderCreate`, `ChangeOrderUpdate`, `ChangeOrderChanges`,
  `ChangeOrderItemAdd`, `ChangeOrderPriceChange`, `ChangeOrderCreated`, `ChangeOrder` and its lines,
  `ChangeOrderApplied`, `ChangeOrderApplyOptions`.
- **`approval-operation`** `createApprovalOperations({ currency, pricesIncludeTax, taxRounding?, onApplied? })` → `approval-list`, `approval-read`
  (read), `approval-create` (create; material, sample or design), `approval-update`, `approval-send`,
  `approval-withdraw`, `approval-approve`, `approval-reject` (write; the last two for a client's `own-work`;
  `approval-approve` takes `{ approvalId }`, who approves coming from the trusted context), `change-order-create`
  (create), `change-order-read` (read), `change-order-update`, `change-order-send` (write).
- **`test-approval-data`** `createTestApprovalJob(database, { accepted?, canceled? })` → a job with two priced items,
  their tasks, a job task, item types with and without a base price, and an accepted quotation, for tests.

### Screens

React pieces for the work's pages, in English and European Portuguese (`locale: "en" | "pt"`), built from
`@sharadox/interface-web-library` (buttons, cards, dialogs, fields, badges, skeletons, notifications) and
`@sharadox/money-web-library`'s `MoneyField`, styled by the interface's custom properties (`InterfaceTheme`). They
follow the application rules: each part reads its data inside its own `Suspense`, showing its real card with a skeleton
meanwhile; every change shows at once with a loader on its button, a notification once answered (`useScreenAction`:
place them inside a `ToastProvider`), and goes back when refused; labels in Title Case; boxes wrap down to 320 px.
Actions are the application's server actions, each answering `null` once done or a refusal `{ reason }`, which the
screens explain in the page's language; the page then reads its data again (`updateTag`). The work's own words come
from one module.

- **`work-words`** `WORK_WORDS` (every word of the screens, `{ en, pt }`: feed, timer, job, quotation, approval,
  units, blockers, every state, refusals), `say(text, locale)`, `explainWorkRefusal({ reason }, locale)` (a known
  refusal's words; a reason the application already put in words, as it is; else "That didn't work"), `writeMoney(money, locale)`, `writeDay("yyyy-mm-dd", locale)`,
  `writeQuantity(quantity, unit, locale)`, `writeRate(basisPoints, locale)`, `localeTag(locale)` (`en-GB`, `pt-PT`),
  `STATE_TONES` (each state's badge tone). Types `WorkLocale`, `WorkText`.
- **`feed-view`** `<FeedView locale feed names timer? jobHref? renderMaterials? onStart onFinish onHold onResume
onPutFirst? onNoteAdd? onTimerStart? onTimerStop? />`: a person's feed (`readFeed`): Now, Next (with what each task waits for), On
  Hold, Assigned to Others (no buttons), in the feed's order, each section with an id for a side menu (`now`, `next`,
  `on-hold`, `assigned-to-others`); each task's type name (`names.taskTypes`), item (`names.items`), state, urgency,
  due day and job number (a link when `jobHref` is given), and its materials as the page draws them
  (`renderMaterials(task)`); after them (beside them where there is room, under them on a phone) Start, Finish, Resume,
  and in "More" Put First (to the top at once; only with
  `onPutFirst`), Add Note (`onNoteAdd(taskId, text)`, `task-note-add`: asks for the note, closes at once with a loader on
  the card, says Note Added, and opens again with the text kept when refused) and Put on Hold (asking why); the timer bar with the running task (`time-entry-running-read`) and Stop
  Timer, and Start Timer on a started task.
- **`job-view`** `<JobView locale job items tasks taskTypes audience? />`: a job's page: number, title, state, start,
  deadline and estimated finish, the share of tasks done; each item with its quantity, state (`readItemState`) and,
  for the staff, its tasks with their states and the tasks they wait for, then the job's own tasks;
  `audience="client"` shows the same without the tasks.
- **`quotation-editor`** `<QuotationEditor locale currency items totals discounts itemTypes editable? onItemAdd
onItemRemove onPriceSet onDiscountAdd onDiscountRemove onSend />`: the staff's quotation for a job not yet accepted:
  its lines with quantity, unit price (Edit Price, Save, Cancel; the form stays open while the server answers, and a
  refused price keeps it as typed, the refusal on the field), VAT rate and Remove; Add Item (type, description,
  quantity); the job's discounts (a percentage or a fixed amount) with Add Discount and Remove; the totals with VAT per
  rate (`totals` null while an item has no price, saying so); Send. Lines, Discounts and Totals are sub-sections
  (interface `Section` level 3), Add Item, Add Discount and Send each in its sub-section's heading row.
  `editable={false}` shows it read-only. Types
  `QuotationEditorItemType`, `QuotationEditorItemAdd`, `QuotationEditorDiscountAdd`.
- **`quotation-client-view`** `<QuotationClientView locale quotation termsHref? pdfHref? documentName? onAccept onDecline />`:
  the client's quotation (`readQuotation`): its heading the document's name (`documentName`, "Quotation" in the locale
  unless told) and number, state, last valid day, its lines in a table that scrolls on its own
  on narrow screens (each discount under its line), the totals, the terms and the PDF (opened beside the page, so the
  answer typed stays; each link only when given, never one to nowhere); while sent, Accept once the full name is
  typed and the terms ticked (with the early start choice: `onAccept({ typedName, earlyStart })`, the proof coming
  from the trusted context), or Decline with an optional reason (`onDecline(reason | null)`), each with its
  notification; once closed, how it ended and on which day ("You accepted this quotation on 4 January 2027.").
- **`approval-view`** `<ApprovalView locale approvals audience? onApprove? onReject? onSend? onWithdraw? />`: a job's approvals
  (`{ approval, changeOrder }`): title, kind, state, description; a change order's added, removed and repriced items
  and the job's total before, after and the difference ("Not yet known" while null); the client's Approve and Reject
  (asking why), the staff's Send to Client and Withdraw, each shown only when given and allowed by the state.
  `audience="client"` never shows a draft nor a withdrawn one, and what waits reads "Waiting for Your Answer".
- **`quotation-total`** `<QuotationTotal locale totals />`: the subtotal, discounts, net, VAT per rate on its base and
  total of a quotation or a job's totals, used by the editor and the client's view.

There are no visual tests yet: the interface library's visual harness isn't exported, and this library has none.

## License

Licença de Código Aberto Sharadox (Sharadox Open Source License), versão 0.3.0. See [LICENSE.md](LICENSE.md): the
[Portuguese text](source/license/portuguese.md) is the binding one, the [English translation](source/license/english.md)
is for convenience.
