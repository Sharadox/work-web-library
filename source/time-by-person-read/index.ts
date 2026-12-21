import type { Kysely } from "kysely";
import { createMoney } from "@sharadox/money-web-library/money";
import { costTime } from "@sharadox/work-web-library/time-cost";
import { listTimeEntries } from "@sharadox/work-web-library/time-entry-list";
import type { TimeReport } from "@sharadox/work-web-library/time-cost/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * The Time per Person report: every time entry starting on the days from `from` to `to` (`yyyy-mm-dd`, inclusive, in
 * the company's time zone; an entry counts whole on the day it starts), per staff member (in alphabetical order) and
 * in total: the minutes, the part on labor task types, and the cost at the hourly cost of each entry's day (minutes
 * without one in `uncostedMinutes`). Throws `WorkRefusal("date-invalid")` or `"date-range-invalid"`.
 *
 * @example
 * const report = await readTimeByPerson(database, { from: "2027-01-01", to: "2027-01-31" }, options);
 */
export async function readTimeByPerson(
  database: Kysely<WorkDatabase>,
  { from, to }: { from: string; to: string },
  options: Pick<WorkOptions, "currency" | "timeZone" | "now">,
): Promise<TimeReport> {
  const entries = await listTimeEntries(database, { from, to }, options);
  const lines = await costTime(database, entries, options);
  const staffMembers = lines.map((line) => ({
    ...line,
    laborMinutes: entries
      .filter((entry) => entry.labor && entry.staffMemberId === line.staffMemberId)
      .reduce((sum, entry) => sum + entry.minutes, 0),
  }));
  const total = (key: "minutes" | "laborMinutes" | "uncostedMinutes") =>
    staffMembers.reduce((sum, line) => sum + line[key], 0);
  return {
    from,
    to,
    staffMembers,
    minutes: total("minutes"),
    laborMinutes: total("laborMinutes"),
    cost: createMoney(
      staffMembers.reduce((sum, line) => sum + line.cost.amount, 0),
      options.currency,
    ),
    uncostedMinutes: total("uncostedMinutes"),
  };
}
