import { sql, type Kysely } from "kysely";
import { currentDay } from "@sharadox/work-web-library/work";
import { propagateDeadlines } from "@sharadox/work-web-library/deadline-propagate";
import { availableDate, readTaskState } from "@sharadox/work-web-library/task-state";
import { readAllTaskBlockers, readOutsideTaskDates } from "@sharadox/work-web-library/task-state-read";
import type { FeedOptions } from "@sharadox/work-web-library/feed-task-read/type";
import type { EstimateTask } from "@sharadox/work-web-library/job-estimate/type";
import type { OpenTaskState } from "@sharadox/work-web-library/task-state/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** One open task's row. */
interface OpenTaskRow {
  id: string;
  task_type_id: string;
  position: number;
  item_id: string | null;
  item_position: number | null;
  job_id: string;
  job_number: string;
  client_party_id: string;
  job_created_at: Date;
  job_priority: number;
  task_priority: number;
  task_starts_on: string | null;
  job_starts_on: string | null;
  task_due_on: string | null;
  job_due_on: string | null;
  on_hold: boolean;
  started: boolean;
  before_acceptance: boolean;
  duration_minutes: number;
}

/** Groups pairs by their first value. */
const groupBy = (pairs: readonly (readonly [string, string])[]) => {
  const grouped = new Map<string, string[]>();
  for (const [key, value] of pairs) {
    const values = grouped.get(key);
    if (values) values.push(value);
    else grouped.set(key, [value]);
  }
  return grouped;
};

/**
 * Every open task (from `task_open`) of the jobs that aren't canceled (and of items neither canceled nor pending a
 * change), as the feed (`selectFeed`) and the estimate (`estimateJobs`) take them: its job's number, client, priority
 * and times (accepted, the open quotation's sending, created), its item's position, its position, the Roles performing
 * its task type, its assignees, its state (`readTaskState`, today in the company's time zone), its own priority, D
 * (`propagateDeadlines` over the open tasks, with `task_type_duration` and the job's deadline), its available date and
 * blockers (the work's and `readOutsideBlockers`'), whether its type may come before acceptance, the open tasks it
 * waits for, its duration, its materials' expected day (from the material blockers: null without, `"unknown"` when one
 * has no date, else the latest) and its outside date (`readOutsideDates`, an appointment's day).
 *
 * @example
 * const tasks = await readFeedTasks(database, options);
 * const feed = selectFeed(tasks, { accountId, roleIds, today, deadlineWindowDays: 7, showUpcomingDays: 14 });
 */
export async function readFeedTasks(database: Kysely<WorkDatabase>, options: FeedOptions): Promise<EstimateTask[]> {
  const { rows } = await sql<OpenTaskRow>`
    select task.id, task.task_type_id, task.position,
      item.id as item_id, item.position as item_position,
      job.id as job_id, job.number as job_number, job.client_party_id, job.created_at as job_created_at,
      coalesce(job_priority.value, 0) as job_priority, coalesce(task_priority.value, 0) as task_priority,
      to_char(task_start.starts_on, 'YYYY-MM-DD') as task_starts_on,
      to_char(job_start.starts_on, 'YYYY-MM-DD') as job_starts_on,
      to_char(task_deadline.due_on, 'YYYY-MM-DD') as task_due_on,
      to_char(job_deadline.due_on, 'YYYY-MM-DD') as job_due_on,
      task_hold.id is not null as on_hold, task_started.id is not null as started,
      task_type_before_acceptance.id is not null as before_acceptance,
      coalesce(task_type_duration.minutes, 0) as duration_minutes
    from task_open
    join task on task.id = task_open.task_id
    left join task_item on task_item.task_id = task.id
    left join item on item.id = task_item.item_id
    left join task_job on task_job.task_id = task.id
    join job on job.id = coalesce(item.job_id, task_job.job_id)
    left join job_priority on job_priority.job_id = job.id
    left join task_priority on task_priority.task_id = task.id
    left join task_start on task_start.task_id = task.id
    left join job_start on job_start.job_id = job.id
    left join task_deadline on task_deadline.task_id = task.id
    left join job_deadline on job_deadline.job_id = job.id
    left join task_hold on task_hold.task_id = task.id
    left join task_started on task_started.task_id = task.id
    left join task_type_before_acceptance on task_type_before_acceptance.task_type_id = task.task_type_id
    left join task_type_duration on task_type_duration.task_type_id = task.task_type_id
    where not exists (select 1 from job_canceled where job_canceled.job_id = job.id)
      and (item.id is null or (
        not exists (select 1 from item_canceled where item_canceled.item_id = item.id)
        and not exists (select 1 from item_pending_change where item_pending_change.item_id = item.id)))`.execute(
    database,
  );
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const jobIds = [...new Set(rows.map((row) => row.job_id))];
  const { rows: times } = await sql<{ job_id: string; accepted_at: Date | null; sent_at: Date | null }>`
    select quotation.job_id,
      min(quotation_accepted.created_at) as accepted_at,
      max(quotation_sent.created_at) filter (where quotation_accepted.id is null
        and not exists (select 1 from quotation_withdrawn where quotation_withdrawn.quotation_id = quotation.id)
        and not exists (select 1 from quotation_declined where quotation_declined.quotation_id = quotation.id)
        and not exists (select 1 from quotation_expired where quotation_expired.quotation_id = quotation.id)) as sent_at
    from quotation
    join quotation_sent on quotation_sent.quotation_id = quotation.id
    left join quotation_accepted on quotation_accepted.quotation_id = quotation.id
    where quotation.job_id in (${sql.join(jobIds)})
    group by quotation.job_id`.execute(database);
  const timesOf = new Map(times.map((time) => [time.job_id, time]));
  const roles = await database
    .selectFrom("task_type_role")
    .select(["task_type_id", "role_id"])
    .orderBy("role_id")
    .execute();
  const rolesOf = groupBy(roles.map((role) => [role.task_type_id, role.role_id] as const));
  const assignees = await database
    .selectFrom("task_assignee")
    .innerJoin("task_open", "task_open.task_id", "task_assignee.task_id")
    .select(["task_assignee.task_id", "task_assignee.account_id"])
    .orderBy("task_assignee.created_at")
    .orderBy("task_assignee.id")
    .execute();
  const assigneesOf = groupBy(assignees.map((assignee) => [assignee.task_id, assignee.account_id] as const));
  const blockers = await readAllTaskBlockers(database, ids, options.readOutsideBlockers);
  const dates = await readOutsideTaskDates(database, ids, options.readOutsideDates);
  const requiredOf = new Map(
    ids.map((id) => [
      id,
      blockers
        .get(id)!
        .filter((blocker) => blocker.kind === "dependency" && blocker.subjectId !== null)
        .map((blocker) => blocker.subjectId!),
    ]),
  );
  const deadlines = propagateDeadlines(
    rows.map((row) => ({
      id: row.id,
      jobId: row.job_id,
      requiredTaskIds: requiredOf.get(row.id)!,
      durationMinutes: row.duration_minutes,
      deadline: row.task_due_on,
      jobDeadline: row.job_due_on,
    })),
    options,
  );
  const today = currentDay(options);
  return rows.map((row) => {
    const taskBlockers = blockers.get(row.id)!;
    const outsideDate = dates.get(row.id) ?? null;
    const availableOn = availableDate([row.job_starts_on, row.task_starts_on, outsideDate]);
    const materials = taskBlockers.filter((blocker) => blocker.kind === "material");
    const time = timesOf.get(row.job_id);
    const acceptedAt = time?.accepted_at ?? null;
    return {
      id: row.id,
      jobId: row.job_id,
      jobNumber: row.job_number,
      clientId: row.client_party_id,
      itemId: row.item_id,
      itemPosition: row.item_position,
      position: row.position,
      taskTypeId: row.task_type_id,
      roleIds: rolesOf.get(row.task_type_id) ?? [],
      assigneeIds: assigneesOf.get(row.id) ?? [],
      state: readTaskState({
        canceled: false,
        finished: false,
        onHold: row.on_hold,
        started: row.started,
        blockers: taskBlockers,
        availableOn,
        today,
      }) as OpenTaskState,
      jobPriority: row.job_priority,
      taskPriority: row.task_priority,
      deadline: deadlines.get(row.id) ?? null,
      acceptedAt,
      sentAt: time?.sent_at ?? null,
      jobCreatedAt: row.job_created_at,
      availableOn,
      blockers: taskBlockers,
      beforeAcceptance: row.before_acceptance,
      jobAccepted: acceptedAt !== null,
      requiredTaskIds: requiredOf.get(row.id)!,
      durationMinutes: row.duration_minutes,
      materialExpectedOn:
        materials.length === 0
          ? null
          : materials.some((blocker) => blocker.expectedOn === null)
            ? "unknown"
            : materials.reduce((latest, blocker) => (blocker.expectedOn! > latest ? blocker.expectedOn! : latest), ""),
      appointmentOn: outsideDate,
    };
  });
}
