import { zonedParts } from "@sharadox/time-web-library/zoned-time";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/** The longest job title, approval title or discount description. */
export const TITLE_MAXIMUM_LENGTH = 200;
/** The longest item description. */
export const DESCRIPTION_MAXIMUM_LENGTH = 2000;
/** The longest note (a job's, a task's) or approval description. */
export const NOTE_MAXIMUM_LENGTH = 10_000;
/** The longest reason (canceling, holding, reopening, declining, rejecting). */
export const REASON_MAXIMUM_LENGTH = 2000;
/** The largest quantity an item may have (`numeric(12, 3)`). */
export const QUANTITY_MAXIMUM = 999_999_999;

/**
 * Starting options for tests and examples: euros, prices with tax, Lisbon, numbers like `J-2027-0001` and
 * `Q-2027-0001`.
 *
 * @example
 * const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-01-04T10:00:00Z") };
 */
export const EXAMPLE_WORK_OPTIONS: WorkOptions = {
  currency: "EUR",
  pricesIncludeTax: true,
  timeZone: "Europe/Lisbon",
  numbering: {
    job: { prefix: "J-", yearly: true, digits: 4 },
    quotation: { prefix: "Q-", yearly: true, digits: 4 },
  },
};

/**
 * The current instant for these options.
 *
 * @example
 * const now = currentTime(options);
 */
export function currentTime(options: Pick<WorkOptions, "now">): Date {
  return options.now ? options.now() : new Date();
}

/**
 * Today's date (`yyyy-mm-dd`) in the company's time zone, by the options' clock.
 *
 * @example
 * currentDay({ timeZone: "Europe/Lisbon", now: () => new Date("2027-01-04T23:30:00Z") }); // "2027-01-04"
 */
export function currentDay(options: Pick<WorkOptions, "now" | "timeZone">): string {
  return zonedParts(currentTime(options), options.timeZone).date;
}
