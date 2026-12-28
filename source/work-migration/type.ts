/** Where work-web-library's tables go, and what they reference outside it. */
export interface WorkMigrationOptions {
  /** The schema of the tables (`platform` by default). */
  schema?: string;
  /**
   * The accounts' table, which acceptances, approvals, assignees and staff members' links reference
   * (`account.account` by default).
   */
  accountTable?: string;
  /** The Roles' table, which task types' performers reference (`account.role` by default). */
  roleTable?: string;
  /** The table of whoever acts, which the audit columns reference (`account.application_account` by default). */
  actorTable?: string;
}

/** A column naming a thing of another library, which an application composing both may give a foreign key. */
export interface WorkOutsideReference {
  table: string;
  column: string;
  /** The other library's table (`party` and `address` from party-web-library, `file` from file-web-library). */
  references: string;
  /** What the key does when the other row goes: `restrict` (it can't go while this points at it) or `cascade`. */
  onDelete: "restrict" | "cascade";
}
