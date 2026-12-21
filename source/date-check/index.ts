import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";

/**
 * A calendar date (`yyyy-mm-dd`, a day that exists) as it is, or `WorkRefusal("date-invalid")`.
 *
 * @example
 * checkDate("2027-01-04"); // "2027-01-04"
 * checkDate("2027-02-30"); // throws date-invalid
 */
export function checkDate(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const day = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : undefined;
  if (!day || day.toISOString().slice(0, 10) !== date) throw new WorkRefusal("date-invalid", { date });
  return date;
}
