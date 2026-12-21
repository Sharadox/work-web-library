import { sql, type Kysely } from "kysely";
import { createMoney } from "@sharadox/money-web-library/money";
import { divideInteger } from "@sharadox/money-web-library/integer-divide";
import { zonedParts } from "@sharadox/time-web-library/zoned-time";
import type { TimeCostLine } from "@sharadox/work-web-library/time-cost/type";
import type { TimeEntry } from "@sharadox/work-web-library/time-entry/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/** Minutes in an hour, for costs per hour. */
const HOUR = 60n;

/**
 * What time entries cost, per staff member (in alphabetical order of their names): each entry at the hourly cost
 * effective on the day it starts (the latest `effective_from` on or before it, in the company's time zone); an entry
 * on a day before any hourly cost counts in `uncostedMinutes` instead. Each line's cost is rounded once (half up).
 *
 * @example
 * const lines = await costTime(database, await listTimeEntries(database, { jobId }, options), options);
 */
export async function costTime(
  database: Kysely<WorkDatabase>,
  entries: readonly TimeEntry[],
  { currency, timeZone }: Pick<WorkOptions, "currency" | "timeZone">,
): Promise<TimeCostLine[]> {
  if (entries.length === 0) return [];
  const staffMemberIds = [...new Set(entries.map(({ staffMemberId }) => staffMemberId))];
  const costs = await database
    .selectFrom("staff_member_hourly_cost")
    .select(["staff_member_id", "amount", sql<string>`to_char(effective_from, 'YYYY-MM-DD')`.as("effective_from")])
    .where("staff_member_id", "in", staffMemberIds)
    .orderBy("staff_member_hourly_cost.effective_from", "desc")
    .execute();
  const lines = new Map<string, { line: Omit<TimeCostLine, "cost">; numerator: bigint }>();
  for (const entry of entries) {
    const found = lines.get(entry.staffMemberId) ?? {
      line: {
        staffMemberId: entry.staffMemberId,
        staffMemberName: entry.staffMemberName,
        minutes: 0,
        uncostedMinutes: 0,
      },
      numerator: 0n,
    };
    lines.set(entry.staffMemberId, found);
    const day = zonedParts(entry.startedAt, timeZone).date;
    const rate = costs.find((cost) => cost.staff_member_id === entry.staffMemberId && cost.effective_from <= day);
    found.line.minutes += entry.minutes;
    if (rate) found.numerator += BigInt(entry.minutes) * BigInt(rate.amount);
    else found.line.uncostedMinutes += entry.minutes;
  }
  return [...lines.values()]
    .map(({ line, numerator }) => ({ ...line, cost: createMoney(Number(divideInteger(numerator, HOUR)), currency) }))
    .sort(
      (first, second) =>
        first.staffMemberName.localeCompare(second.staffMemberName) ||
        first.staffMemberId.localeCompare(second.staffMemberId),
    );
}
