import { sql, type Kysely } from "kysely";
import { readJobState } from "@sharadox/work-web-library/job-state";
import type { JobState } from "@sharadox/work-web-library/job-state/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { JobSummary } from "@sharadox/work-web-library/job-select/type";

/** Whether a job's fact table has its row. */
const fact = (table: string) =>
  sql<boolean>`exists (select 1 from ${sql.table(table)} where ${sql.ref(`${table}.job_id`)} = job.id)`;

/** The facts a job's state is read from, as SQL over the row `job`. */
const FACTS = {
  canceled: fact("job_canceled"),
  closed: fact("job_closed"),
  delivered: fact("job_delivered"),
  accepted: sql<boolean>`exists (select 1 from quotation join quotation_accepted on quotation_accepted.quotation_id = quotation.id
    where quotation.job_id = job.id)`,
  sent: sql<boolean>`exists (select 1 from quotation join quotation_sent on quotation_sent.quotation_id = quotation.id
    where quotation.job_id = job.id
      and not exists (select 1 from quotation_accepted where quotation_accepted.quotation_id = quotation.id)
      and not exists (select 1 from quotation_declined where quotation_declined.quotation_id = quotation.id)
      and not exists (select 1 from quotation_expired where quotation_expired.quotation_id = quotation.id)
      and not exists (select 1 from quotation_withdrawn where quotation_withdrawn.quotation_id = quotation.id))`,
  started: sql<boolean>`(exists (select 1 from task_started join task_job on task_job.task_id = task_started.task_id
      where task_job.job_id = job.id)
    or exists (select 1 from task_started join task_item on task_item.task_id = task_started.task_id
      join item on item.id = task_item.item_id where item.job_id = job.id))`,
};

/**
 * A job's state in SQL, the same rules as `readJobState` (for filtering a list by state).
 *
 * @example
 * query.where(sql`${jobStateExpression(today)} = ${"booked"}`);
 */
export function jobStateExpression(today: string) {
  return sql<JobState>`case when ${FACTS.canceled} then 'canceled' when ${FACTS.closed} then 'closed'
    when ${FACTS.delivered} then 'delivered'
    when ${FACTS.accepted} then case when ${FACTS.started} then 'in-progress'
      when (select starts_on from job_start where job_start.job_id = job.id) > ${today}::date then 'booked'
      else 'accepted' end
    when ${FACTS.sent} then 'quoted' else 'draft' end`;
}

/** A date column of a job's presence table, as `yyyy-mm-dd`, or null. */
const date = (table: string, column: string) =>
  sql<string | null>`(select to_char(${sql.ref(`${table}.${column}`)}, 'YYYY-MM-DD') from ${sql.table(table)}
    where ${sql.ref(`${table}.job_id`)} = job.id)`;

/**
 * Selects jobs with everything a summary needs (their facts, priority and dates), for `toJobSummary`.
 *
 * @example
 * const rows = await selectJobs(database).where("job.id", "=", jobId).execute();
 */
export function selectJobs(database: Kysely<WorkDatabase>) {
  return database
    .selectFrom("job")
    .leftJoin("job_priority", "job_priority.job_id", "job.id")
    .select([
      "job.id",
      "job.number",
      "job.title",
      "job.client_party_id",
      "job.created_at",
      "job_priority.value as priority",
    ])
    .select([
      FACTS.canceled.as("canceled"),
      FACTS.closed.as("closed"),
      FACTS.delivered.as("delivered"),
      FACTS.accepted.as("quotation_accepted"),
      FACTS.sent.as("quotation_sent"),
      FACTS.started.as("task_started"),
      date("job_start", "starts_on").as("start_on"),
      date("job_deadline", "due_on").as("deadline_on"),
      date("job_finish_estimate_manual", "finish_on").as("finish_estimate_on"),
    ]);
}

/** A row of `selectJobs`. */
export type JobRow = Awaited<ReturnType<ReturnType<typeof selectJobs>["executeTakeFirstOrThrow"]>>;

/**
 * A row of `selectJobs` as a summary, its state read from its facts by `readJobState` on `today`.
 *
 * @example
 * const summary = toJobSummary(row, currentDay(options));
 */
export function toJobSummary(row: JobRow, today: string): JobSummary {
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    clientPartyId: row.client_party_id,
    state: readJobState({
      canceled: row.canceled,
      closed: row.closed,
      delivered: row.delivered,
      quotationAccepted: row.quotation_accepted,
      quotationSent: row.quotation_sent,
      taskStarted: row.task_started,
      startOn: row.start_on,
      today,
    }),
    priority: row.priority,
    startOn: row.start_on,
    deadlineOn: row.deadline_on,
    finishEstimateOn: row.finish_estimate_on,
    createdAt: row.created_at,
  };
}
