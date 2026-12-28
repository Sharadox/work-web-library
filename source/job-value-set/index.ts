import { sql, type Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockJob } from "@sharadox/work-web-library/job-lock";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** A job's presence table holding one value, and its column. */
export type JobValueTable =
  | { table: "job_priority"; column: "value"; value: number | null }
  | { table: "job_start"; column: "starts_on"; value: string | null }
  | { table: "job_deadline"; column: "due_on"; value: string | null }
  | { table: "job_finish_estimate_manual"; column: "finish_on"; value: string | null }
  | { table: "job_address"; column: "address_id"; value: string | null };

/**
 * Sets one of a job's optional values (its presence row made or changed), or removes it (null), on a job neither
 * canceled nor closed. Refuses `job-missing`, `job-canceled`, `job-closed`.
 *
 * @example
 * await setJobValue(database, jobId, { table: "job_priority", column: "value", value: 10 });
 */
export async function setJobValue(
  database: Kysely<WorkDatabase>,
  jobId: string,
  { table, column, value }: JobValueTable,
) {
  return inTransaction(database, async (transaction) => {
    await lockJob(transaction, jobId);
    if (value === null) {
      await sql`delete from ${sql.table(table)} where job_id = ${jobId}`.execute(transaction);
    } else {
      await sql`insert into ${sql.table(table)} (job_id, ${sql.ref(column)}) values (${jobId}, ${value})
        on conflict (job_id) do update set ${sql.ref(column)} = excluded.${sql.ref(column)}`.execute(transaction);
    }
  });
}
