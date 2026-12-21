import { sql, type Kysely } from "kysely";
import { readPage } from "@sharadox/interface-web-library/page";
import { jobStateExpression, selectJobs, toJobSummary } from "@sharadox/work-web-library/job-select";
import { currentDay } from "@sharadox/work-web-library/work";
import type { Page } from "@sharadox/interface-web-library/page/type";
import type { JobListInput } from "@sharadox/work-web-library/job-list/type";
import type { JobSummary } from "@sharadox/work-web-library/job-select/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** A text for `like` that matches itself only (its `%`, `_` and `\` escaped). */
const literal = (text: string) => text.replace(/[\\%_]/g, (character) => `\\${character}`);

/**
 * A page of jobs as lists show them (`JobSummary`), newest first, up to 100 at a time (`readPage`): all of them, or
 * those in a state (on today in the company's time zone), of a client, or whose number or title holds every word
 * searched (case aside). Throws `PageInputError` for a wrong `limit` or `cursor`.
 *
 * @example
 * const page = await listJobs(database, { state: "accepted" }, options);
 * const next = await listJobs(database, { state: "accepted", cursor: page.nextCursor }, options);
 */
export async function listJobs(
  database: Kysely<WorkDatabase>,
  { state, clientPartyId, search, cursor, limit }: JobListInput,
  options: Pick<WorkOptions, "timeZone" | "now">,
): Promise<Page<JobSummary>> {
  const today = currentDay(options);
  let query = selectJobs(database);
  if (state !== undefined) query = query.where(sql<boolean>`${jobStateExpression(today)} = ${state}`);
  if (clientPartyId !== undefined) query = query.where("job.client_party_id", "=", clientPartyId);
  for (const word of search?.trim().split(/\s+/).filter(Boolean) ?? []) {
    const pattern = `%${literal(word)}%`;
    query = query.where((expression) =>
      expression.or([expression("job.number", "ilike", pattern), expression("job.title", "ilike", pattern)]),
    );
  }
  const page = await readPage(query, [{ expression: sql`job.id`, direction: "desc", type: "uuid" }], { cursor, limit });
  return { items: page.items.map((row) => toJobSummary(row, today)), nextCursor: page.nextCursor };
}
