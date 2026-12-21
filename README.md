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
`{ prefix: "", yearly: false, digits: 1 }` → `54`, continuing a count set with `setSequence`).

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
| Quotations    | `quotation` (version per job, number, valid until, net + tax = total), `quotation_tax` (per rate), `quotation_line` (the item frozen, **RESTRICT**), `quotation_line_discount`, `quotation_discount`, `quotation_file`, `quotation_terms`; facts `quotation_sent`, `quotation_viewed`, `quotation_accepted` (+ `_by`, `_account`, `_early_start`), `quotation_declined` (+ `_reason`), `quotation_withdrawn`, `quotation_expired`. One open sent quotation per job                                                                                                                                                                                        |
| Tasks         | `task` (task type **RESTRICT**, position) of an item or of the job (1: `task_item`, `task_job`), `task_after_items`, `task_note`, `task_template_origin`, `task_job_template_origin` (**RESTRICT**), `task_dependency` (same job, no loops), `task_priority`, `task_start`, `task_deadline`, `task_assignee`, `task_hold`, facts `task_started`, `task_finished`, `task_canceled`, `task_reopened`, and `task_open` (kept by triggers)                                                                                                                                                                                                                    |
| Approvals     | `approval` with `approval_description`, `approval_item`, a kind (1: `_material`, `_sample`, `_design`, `_change_order`), `approval_blocks_task`, facts `approval_sent`, `approval_approved` (+ `_by`, `_account`), `approval_rejected`, `approval_withdrawn`                                                                                                                                                                                                                                                                                                                                                                                              |
| Change orders | `change_order`, `change_order_approval`, `change_order_item_added`, `change_order_item_removed`, `change_order_price_changed`, `item_pending_change`, `change_order_applied` (nothing changes once applied)                                                                                                                                                                                                                                                                                                                                                                                                                                               |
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
- **`work-operation`** `declareOperation(operation)`; type `WorkOperation` (`{ name, way, description, input, output, run(database, input) }`, zod schemas), `WorkOperationWay`.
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

### Estimate

- **`job-estimate`** `estimateJobs(tasks: EstimateTask[], { today, workers, workdays, hours, deadlineWindowDays })` →
  `{ jobs: { jobId, finishOn, uncertain }[], tasks: Map<taskId, { startOn, finishOn }> }`. Tasks in the global order
  (dependencies first) go to the worker who finishes them first (their assignees, else anyone with one of the task
  type's Roles), filling each worker's workdays (the hours, absences aside), never before today, their dependencies'
  finish, their available date, their materials (`materialExpectedOn`: null arrived, a date, or `"unknown"`: 7 days
  and uncertain) and their appointment. A started task has half its duration left; a task nobody can do sits at its
  earliest workday and makes its job uncertain. Types `EstimateTask`, `Worker`, `WorkerAbsence`, `EstimateOptions`,
  `TaskEstimate`, `JobEstimate`, `Estimate`.

### Approvals and change orders

The client approves materials, samples, designs and the changes after acceptance (change orders). Each function runs
in one transaction (joining the caller's), locks the approval it answers, checks the transition with
`checkApprovalTransition`, and turns the triggers' same-job refusals (`23514`) into `WorkRefusal`s.

- **`approval`** `APPROVAL_KINDS` (`material`, `sample`, `design`, `change-order`), `APPROVAL_KIND_TABLES`,
  `APPROVAL_COMMENT_MAXIMUM_LENGTH`, `normalizeTypedText(text, maximum, reason)`. Types in `approval/type`:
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
ipAddress, userAgent }, options?)`: the proof (`approval_approved`, `approval_approved_by`,
  `approval_approved_account`; the user agent cut to 1000 characters); a change order's approval applies the change
  order in the same transaction (`applyChangeOrder` with `options.onApplied`). Refusals: `approval-missing`,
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
- **`change-order-read`** `readChangeOrder(database, changeOrderId, { currency })` → `ChangeOrder | null`: number,
  approval, title, state, `applied`, `addedItems`, `removedItems`, `repricedItems` (each line's quantity × unit
  amount as `Money`), and `totalBefore`, `totalAfter`, `difference`: the sum of the job's lines before discounts and
  tax (the exact totals come from the job's totals calculation).
- **`change-order-apply`** `applyChangeOrder(transaction, changeOrderId, options?)` → `{ changeOrderId, jobId,
addedItemIds, removedItemIds }`: deletes `item_pending_change`, writes `item_canceled` for removals and
  `task_canceled` for their open tasks, the new unit amounts (with `item_price_manual`) and `change_order_applied`,
  then calls `options.onApplied?.(transaction, applied)` in the same transaction (tasks for the added items, payment
  requests, commissions). Refusals: `change-order-missing`, `change-order-applied`.
- **`change-order-write`** `checkChangeOrderChanges(changes)`, `writeChangeOrderChanges(transaction, { changeOrderId,
jobId }, checked)`; **`change-order-find`** `findChangeOrder(database, changeOrderId)`; **`change-order-job-lock`**
  `lockChangeableJob(transaction, jobId)`; **`change-order-pending-delete`** `deletePendingItems(transaction,
changeOrderId)`. Types in `change-order/type`: `ChangeOrderCreate`, `ChangeOrderUpdate`, `ChangeOrderChanges`,
  `ChangeOrderItemAdd`, `ChangeOrderPriceChange`, `ChangeOrderCreated`, `ChangeOrder` and its lines,
  `ChangeOrderApplied`, `ChangeOrderApplyOptions`.
- **`approval-operation`** `createApprovalOperations({ currency, onApplied? })` → `approval-list`, `approval-read`
  (read), `approval-create` (create; material, sample or design), `approval-update`, `approval-send`,
  `approval-withdraw`, `approval-approve`, `approval-reject` (write; the last two for a client's `own-work`, the
  application filling `accountId`, `person`, `ipAddress` and `userAgent` from the session), `change-order-create`
  (create), `change-order-read` (read), `change-order-update`, `change-order-send` (write).
- **`test-approval-data`** `createTestApprovalJob(database, { accepted?, canceled? })` → a job with two priced items,
  their tasks, a job task, item types with and without a base price, and an accepted quotation, for tests.

## License

Licença de Código Aberto Sharadox (Sharadox Open Source License), versão 0.3.0. See [LICENSE.md](LICENSE.md): the
[Portuguese text](source/license/portuguese.md) is the binding one, the [English translation](source/license/english.md)
is for convenience.
