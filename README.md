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

- **`work`** `EXAMPLE_WORK_OPTIONS`, `currentTime(options)`, the text limits (`TITLE_MAXIMUM_LENGTH`…); types
  `WorkOptions`, `NumberFormat` in `work/type`.
- **`work-refusal`** `WorkRefusal(reason, detail?)`, `isWorkRefusal`.
- **`number-next`** `nextNumber(database, kind, format, { timeZone, now })` → the next display number of a kind
  (`job`, `quotation`), counted per year when the format is yearly; `writeNumber(format, year, value)`.
- **`sequence-set`** `setSequence(database, { identifier, lastValue })`: where a count stands (`quotation` at 53).
  Refusal: `sequence-invalid`.

## License

Licença de Código Aberto Sharadox (Sharadox Open Source License), versão 0.3.0. See [LICENSE.md](LICENSE.md): the
[Portuguese text](source/license/portuguese.md) is the binding one, the [English translation](source/license/english.md)
is for convenience.
