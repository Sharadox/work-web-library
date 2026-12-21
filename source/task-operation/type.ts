import type { Kysely } from "kysely";
import type { FeedOptions } from "@sharadox/work-web-library/feed-task-read/type";
import type { Worker } from "@sharadox/work-web-library/job-estimate/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** What the task operations need: the feed's options, and who works (for the estimate). */
export interface TaskOperationOptions extends FeedOptions {
  /** The people doing tasks, with their platform Roles and absences (the platform reads them from the account system and its absences). */
  readWorkers: (database: Kysely<WorkDatabase>) => Promise<readonly Worker[]>;
}
