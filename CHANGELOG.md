# Changelog

What changed in each version of `@sharadox/work-web-library`, newest first.

## 0.2.1

Documentation from its JSDoc: documentation.json, llms.txt and a short README, written by documentation-generate; a shorter agent guide.

## 0.2.0

The quotation editor's Lines, Discounts and Totals are sub-sections (interface Section level 3), Add Item, Add Discount and Send each in its heading's row. Feed tasks: Start, Hold and Finish in one row at the end of each card (full width on phones), the materials over the card's width, the job written "Job 1012"; job numbers in the feed ordered by value (999 before 1001); states told apart by tone (accepted info, booked planned, in progress progress, quoted and sent waiting). Then development's 0.1.18 (below) folded in. Then development's 0.1.19 (below) folded in.

## 0.1.19

interface-web-library 0.5.13: on a phone a card's buttons share the row even when drawn wide.

## 0.1.18

interface-web-library 0.5.12: a card's actions on one row, open lists never painted over.

## 0.1.17

One copy of each library: interface 0.5.11-development.80, money 0.1.10-development.36.

## 0.1.16

Titled cards and sections say what they are, in plain words (English and Portuguese); a unit test checks none goes without. Interface 0.5.10, money 0.1.9.

## 0.1.15

Document numbers as <year>/<number>: a NumberFormat's separator ("/" writes 2027/1), and QuotationClientView's documentName for the heading.

## 0.1.14

interface-web-library 0.5.9 (notifications above dialogs) and the builds using it.

## 0.1.13

A feed task's actions stay after its details (beside them, under them on a phone), never above its name now that a card's own action comes first.

## 0.1.12

Built with interface-web-library 0.5.8-development.69 and the newest file and money builds.

## 0.1.11

Edit Price keeps its form open while the server answers (Save shows its loader): a refused price stays as typed, the refusal on the field, the old price shown again.

## 0.1.10

Uses interface-web-library 0.5.7-development.66 and money-web-library 0.1.6-development.24, so every library of the platform installs one copy of them.

## 0.1.9

Uses the newest development builds (web-library 0.12.1-development.75, interface-web-library 0.5.5-development.59 and the libraries below them), so the Luis Pires Decor sites install one copy of each.

## 0.1.8

Time per Person adds laborCost (per person and in total): the labor minutes' cost by the same costTime rule Profit per Job's labor uses, so the two reports agree; the README states the one rule for minutes and cost.

## 0.1.7

The feed's More menu has Add Note (FeedView's optional onNoteAdd): it asks for the note, closes at once with a loader on the card, says Note Added, and opens again with the text kept when refused. Uses interface-web-library 0.5.4-development.56 and money-web-library 0.1.4-development.17, one copy each.

## 0.1.6

Starting or resuming a task starts the caller's timer (a time entry for the staff member linked to their Account), and holding a task stops its timers, so the Time per Person and profit reports count the work.

## 0.1.5

The Add Item dialog's fields take its full width, and the quotation's Download PDF and Terms links no longer prefetch their files (the prefetch was refused by CORS).

## 0.1.4

The client's quotation shows how it ended and on which day, links its terms only when there are some, and shows a refusal's real words (every quotation and approval refusal now has words; a reason the application already put in words shows as it is).

## 0.1.3

interface-web-library 0.5.3: one copy.

## 0.1.2

FeedView: each section has an id for a side menu (now, next, on-hold, assigned-to-others), renderMaterials draws a task's materials under its details, and onPutFirst is optional (no Put First without it). ApprovalView takes audience="client": no drafts nor withdrawn approvals, and what waits reads Waiting for Your Answer. Moves to interface-web-library 0.5.2-development.50 and money-web-library 0.1.2-development.11, the one interface build every site shares.

## 0.1.1

Pins the platform's shared development builds: interface-web-library 0.5.0-development.43 and money-web-library 0.1.1-development.7, so every platform library gets one copy of each.

## 0.1.0

- The work's tables, built with database-web-library's schema helpers (UUIDv7 ids, audit columns, one table per type
  checked at commit, facts and presence tables, triggers refusing impossible combinations), into any schema
  (`platform` by default), and `createTestWorkDatabase` for tests.
- `WorkOptions`, `WorkRefusal`, display numbers (`nextNumber`, yearly or running, and `setSequence`).
- States computed from facts, with their transitions checked and refused by identifier: tasks (`readTaskState`,
  `checkTaskTransition`), quotations (`readQuotationState`, `checkQuotationTransition`), jobs (`readJobState`), items
  (`readItemState`) and approvals (`readApprovalState`, `checkApprovalTransition`).
- Workday arithmetic (`addWorkdays`, `subtractWorkdays`, `isWorkday`, `nextWorkday`, `durationWorkdays`).
- Deadline propagation backward through task dependencies (`propagateDeadlines`).
- Each person's feed (`selectFeed`: Now, Next, On Hold, Assigned to Others) in the plan's order (`compareFeedTasks`,
  `orderTasks`), and "Put First" (`firstPriority`).
- The estimated finish of every job, a deterministic list schedule over the workers' capacity (`estimateJobs`).
- Staff members linked to Accounts, with hourly costs from a date; time entries timed (one running per person) or
  typed in, stopped when their task is finished or canceled (migration `0002-time-stop`); labor per job and the Time
  per Person report, costed at the hourly cost of each entry's day; their operations (`createTimeOperations`).
- The work's configuration written and read (`writeWorkConfiguration`, `readWorkConfiguration`): tax rates, task
  types and their Roles, item types with base prices and task templates, job-level tasks; rows left out deleted unless
  still used (answered as kept); base price changes copied to items that follow them. Terms versions
  (`createTermsVersion`, `listTermsVersions`).
- Jobs (`createJob`, `readJob`, `listJobs`, `updateJob`, notes, priority, start, deadline, promised finish,
  `cancelJob`, `deleteJob`, `deliverJob`, `closeJob`), items (`createItem` with labels, `readItem`, `listItems`,
  `readItemByLabel`, `updateItem`, `setItemPrice`, `resetItemPrice`, `cancelItem`) and discounts (`createDiscount`,
  `updateDiscount`, `deleteDiscount`), and their operations (`createJobOperations`).
- Job totals (`calculateJobTotals`, money-web-library's `calculateTotals` over the active items and their discounts)
  and quotations: frozen drafts (`freezeQuotation`), their PDF (`attachQuotationFile`), sending (withdrawing the open
  one), views, acceptance with its proof and an `onAccepted` hook in the same transaction, declining, withdrawing,
  the hourly expiry and extending (`readQuotation`, `listQuotations`), and their operations
  (`createQuotationOperations`). Each quotation line keeps the unit its item type had when it was frozen
  (`quotation_line_unit_piece`, `_meter`, `_square_meter`, migration `0003-quotation-line-unit`), so a sent quotation
  never changes when an item type's unit does.
- Tasks from the database: made from templates (`createItemTasks`, `createJobTasks`), their work-side blockers
  (`readTaskBlockers`) merged with other libraries' (`readOutsideBlockers`, `readOutsideDates`), states, reading and
  listing, notes, the transitions (finishing or canceling the last one delivers the job), assignees, priorities ("Put
  First"), start and due days, dependencies (loops and other jobs refused), and their operations
  (`createTaskOperations`).
- Each person's feed and the estimate read from the database (`readFeedTasks`, `readFeed`, `estimateWork`).
- Approvals (`createApproval`, `updateApproval`, `sendApproval`, `approveApproval` with its proof, `rejectApproval`,
  `withdrawApproval`, `readApproval`, `listApprovals`) and change orders (`createChangeOrder`, `updateChangeOrder`,
  `sendChangeOrder`, `readChangeOrder`, `applyChangeOrder`, applied when their approval is approved, with an
  `onApplied` hook in the same transaction), and their operations (`createApprovalOperations`).
- Wired together: accepting a quotation makes the job's tasks (`createJobTasks`; `taskIds` in its answer); applying a
  change order makes its added items' tasks, cancels its removed items' tasks as canceling a task does
  (`writeTaskCancel`, holds deleted) and delivers the job when nothing is left, and keeps the job's exact totals before
  and after it (migration `0004-change-order-total`), which `readChangeOrder` reads (`calculateJobTotals`, discounts and
  tax included).
- Operations run with a trusted context (`run(database, input, context)`, `createOperationContext`): `quotation-accept`,
  `approval-approve`, `feed-read` and `task-first-put` read the caller from it, never from their input; the timer bar's
  `time-entry-running-read`; every operation in one registry (`createWorkOperations`).
- One module for the value checks (`value-check`, replacing `date-check`, `task-value-check` and
  `normalizeTypedText`), one job lock (`lockJob`, replacing `lockChangeableJob`), the job's discounts read once
  (`readDiscounts`) and base prices copied once (`copyBasePrice`), and shared test fixtures (`test-job-fixture`).
- The screens, in English and Portuguese, from interface-web-library's pieces: the role feed with its timer bar
  (`FeedView`), the job page for the staff and the client (`JobView`), the quotation editor (`QuotationEditor`), the
  client's quotation with Accept and Decline (`QuotationClientView`), approvals and change orders (`ApprovalView`),
  the totals (`QuotationTotal`), and their words (`work-words`).
