# work-web-library: agent guide

Read the workspace guide first, [`../sharadox-tool/AGENTS.md`](https://github.com/Sharadox/sharadox-tool/blob/index/AGENTS.md): its rules are never broken, and its topic files in `../sharadox-tool/agent/topic/` (`library.md` and `engineering-standard.md` here) hold the details. This file holds only what is particular to this repository.

## What it is for

Work for web applications: quotations, jobs, items, tasks and their dependencies, priorities, dates, holds, approvals, change orders, time entries and each person's feed of tasks.

## Commands

`pnpm install`, then `pnpm verify` runs every quick check (format, lint, type check, unit tests, build); `ship` runs it before pushing. Also:

- **Test:** `pnpm test:unit` (Vitest, 100% coverage), `pnpm test:benchmark`.
- **Build:** `pnpm build`.
- **Documentation:** `pnpm documentation:build` (`documentation-generate`: `documentation.json`, `llms.txt` and the README from the JSDoc and `source/guide/index.md`; never edit those three by hand, `pnpm lint` fails while they are stale).

## Where it fits

A library of the platform (see the workspace's `plan/2026-12-21-platform.md`, Libraries, Data model, States and Feed):
it holds no other domain library's code (a job's client party, a visit's address and a quotation's file are ids listed
in `WORK_OUTSIDE_REFERENCES`, keyed by the application) and doesn't depend on the account system (the platform gives
the account tables' names to `migrateWork`). Its tables follow the workspace's Database rules, built with
database-web-library's helpers; its migrations are forward only (add a new numbered one, never edit an applied one).
States are computed from facts by pure functions; every action is also a declared operation; every screen's words are
in English and Portuguese.

**Who calls is never input.** Every operation runs as `run(database, input, context)`: `input` is what an agent or a
browser sends and never names the caller; the Account, Roles, person, IP address and user agent come from the trusted
`context` (`createOperationContext`, filled by the application from the session and the request), and an operation
that needs them refuses `caller-missing` without them. A new operation that acts for the caller or keeps a proof of
them reads them from `context` only.

## Specialist

An agent opened here is this repository's specialist (the workspace guide's "Agents and worktrees"): it changes only this repository, ships with `ship`, `check` and `merge`, and reports back to the orchestrator.

## License

Sharadox Open Source License (Licença de Código Aberto Sharadox), version 0.3.0 (`LICENSE.md`; see `license.md`).
