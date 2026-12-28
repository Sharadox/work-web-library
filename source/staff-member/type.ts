import type { Money } from "@sharadox/money-web-library/money/type";

/** Someone whose time is recorded: kept for labor history after their Account goes. */
export interface StaffMember {
  id: string;
  /** Copied from the Account when made, and updated while linked. */
  name: string;
  /** The Account it is linked to, or null (never linked, or unlinked). */
  accountId: string | null;
  createdAt: Date;
}

/** What an hour of a staff member costs from a date on, until the next one. */
export interface HourlyCost {
  id: string;
  staffMemberId: string;
  amount: Money;
  /** `yyyy-mm-dd`, in the company's time zone. */
  effectiveFrom: string;
}
