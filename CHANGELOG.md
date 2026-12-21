# Changelog

What changed in each version of `@sharadox/work-web-library`, newest first.

## 0.1.0

- The work's tables, built with database-web-library's schema helpers (UUIDv7 ids, audit columns, one table per type
  checked at commit, facts and presence tables, triggers refusing impossible combinations), into any schema
  (`platform` by default), and `createTestWorkDatabase` for tests.
- `WorkOptions`, `WorkRefusal`, display numbers (`nextNumber`, yearly or running, and `setSequence`).
