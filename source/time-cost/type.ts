import type { Money } from "@sharadox/money-web-library/money/type";

/** One staff member's time and what it cost. */
export interface TimeCostLine {
  staffMemberId: string;
  staffMemberName: string;
  minutes: number;
  /** The minutes at the hourly cost effective on each entry's day, rounded once per staff member (half up). */
  cost: Money;
  /** Minutes on days before the staff member's first hourly cost: their cost is unknown, left out of `cost`. */
  uncostedMinutes: number;
}

/** The labor on a job: the time on its tasks whose task type counts as labor, per staff member and in total. */
export interface JobLabor {
  jobId: string;
  staffMembers: TimeCostLine[];
  minutes: number;
  cost: Money;
  uncostedMinutes: number;
}

/** One staff member's line in the Time per Person report. */
export interface TimeReportLine extends TimeCostLine {
  /** The part of `minutes` on tasks whose task type counts as labor. */
  laborMinutes: number;
  /** What `laborMinutes` cost, by the same rule as `cost` (what Profit per Job's labor counts). */
  laborCost: Money;
}

/** The Time per Person report: every entry starting on the days from `from` to `to`, per staff member and in total. */
export interface TimeReport {
  from: string;
  to: string;
  staffMembers: TimeReportLine[];
  minutes: number;
  laborMinutes: number;
  cost: Money;
  laborCost: Money;
  uncostedMinutes: number;
}
