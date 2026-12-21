import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** A migrated work database in memory, with stand-ins for the account system's tables. */
export interface TestWorkDatabase extends MemoryDatabase<WorkDatabase> {
  /** Adds a row to the stand-in `account.account`, returning its id. */
  createAccount: () => Promise<string>;
  /** Adds a row to the stand-in `account.role` (a Role performing task types), returning its id. */
  createRole: () => Promise<string>;
  /** Adds a row to the stand-in `account.application_account` (whoever acts, for the audit columns), returning its id. */
  createActor: () => Promise<string>;
  /** Deletes a stand-in account (its acceptance and approval links, assignments and staff link go with it). */
  deleteAccount: (accountId: string) => Promise<void>;
}
