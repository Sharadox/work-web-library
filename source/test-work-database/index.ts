import { sql } from "kysely";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import { migrateWork } from "@sharadox/work-web-library/work-migrate";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

/** Makes a row in one of the stand-in tables and returns its id. */
async function insertId(database: TestWorkDatabase["database"], table: "account" | "role" | "application_account") {
  const { rows } = await sql<{
    id: string;
  }>`insert into ${sql.table(`account.${table}`)} default values returning id`.execute(database);
  return rows[0]!.id;
}

/**
 * A Postgres in memory (PGlite) with the work's tables migrated into `platform`, the connection looking there first,
 * and stand-ins for the account system's `account.account`, `account.role` and `account.application_account` (an id
 * each): for this library's tests, and for any application's tests of work without the account system.
 *
 * @example
 * const memory = await createTestWorkDatabase();
 * const roleId = await memory.createRole();
 * await memory.close();
 */
export async function createTestWorkDatabase(): Promise<TestWorkDatabase> {
  const memory = await createMemoryDatabase<WorkDatabase>();
  const { database } = memory;
  await sql`create schema account;
    create table account.account (id uuid primary key default uuidv7());
    create table account.role (id uuid primary key default uuidv7());
    create table account.application_account (id uuid primary key default uuidv7())`.execute(database);
  await migrateWork(database);
  await sql`select set_config('search_path', 'platform, public', false)`.execute(database);
  return {
    ...memory,
    createAccount: () => insertId(database, "account"),
    createRole: () => insertId(database, "role"),
    createActor: () => insertId(database, "application_account"),
    deleteAccount: async (accountId) => {
      await sql`delete from account.account where id = ${accountId}`.execute(database);
    },
  };
}
