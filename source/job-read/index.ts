import { sql, type Kysely } from "kysely";
import { readDiscounts } from "@sharadox/work-web-library/discount-select";
import { selectJobs, toJobSummary } from "@sharadox/work-web-library/job-select";
import { currentDay } from "@sharadox/work-web-library/work";
import type { Job } from "@sharadox/work-web-library/job-select/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** Counts rows of a SQL query as a number. */
const count = (query: ReturnType<typeof sql>) => sql<string>`(select count(*) from (${query}) as counted)`;

/**
 * Reads a job (null when there is none): its summary with its state (`readJobState` from its facts, on today in the
 * company's time zone), address, cancel reason, notes (oldest first), job discounts and counts (items not canceled,
 * tasks, open tasks, quotations).
 *
 * @example
 * const job = await readJob(database, jobId, options);
 * if (!job) throw new WorkRefusal("job-missing");
 */
export async function readJob(
  database: Kysely<WorkDatabase>,
  jobId: string,
  options: Pick<WorkOptions, "currency" | "timeZone" | "now">,
): Promise<Job | null> {
  const tasks = sql`select task_id from task_job where task_job.job_id = job.id
    union all select task_id from task_item join item on item.id = task_item.item_id where item.job_id = job.id`;
  const row = await selectJobs(database)
    .leftJoin("job_address", "job_address.job_id", "job.id")
    .leftJoin("job_canceled", "job_canceled.job_id", "job.id")
    .select(["job_address.address_id", "job_canceled.reason_text"])
    .select([
      count(sql`select 1 from item where item.job_id = job.id
        and not exists (select 1 from item_canceled where item_canceled.item_id = item.id)`).as("item_count"),
      count(tasks).as("task_count"),
      count(sql`select 1 from task_open where task_open.task_id in (${tasks})`).as("open_task_count"),
      count(sql`select 1 from quotation where quotation.job_id = job.id`).as("quotation_count"),
    ])
    .where("job.id", "=", jobId)
    .executeTakeFirst();
  if (!row) return null;
  const notes = await database
    .selectFrom("job_note")
    .select(["id", "text", "created_at", "created_by"])
    .where("job_id", "=", jobId)
    .orderBy("id")
    .execute();
  const discounts = await readDiscounts(database, "job", [jobId], options.currency);
  return {
    ...toJobSummary(row, currentDay(options)),
    addressId: row.address_id,
    canceledReason: row.reason_text,
    notes: notes.map((note) => ({
      id: note.id,
      text: note.text,
      createdAt: note.created_at,
      createdBy: note.created_by,
    })),
    discounts: discounts.get(jobId) ?? [],
    counts: {
      items: Number(row.item_count),
      tasks: Number(row.task_count),
      openTasks: Number(row.open_task_count),
      quotations: Number(row.quotation_count),
    },
  };
}
