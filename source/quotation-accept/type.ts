import type { Kysely } from "kysely";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** A client accepting a quotation, and the proof kept of it. */
export interface QuotationAcceptInput {
  quotationId: string;
  /** The signed-in Account accepting (the application checks it is linked to the job's client). */
  accountId: string;
  /** The Account as it is now (Name, Identifier, main Email), copied so the proof outlives it. */
  person: { name: string; identifier: string; email: string };
  /** The name the client typed to accept. */
  typedName: string;
  ipAddress: string;
  userAgent: string;
  /** The client asked for work to start within the withdrawal period. */
  earlyStart: boolean;
}

/** What `onAccepted` is told. */
export interface QuotationAccepted {
  quotationId: string;
  jobId: string;
  /** The job's tasks made on acceptance (`createJobTasks`: its items' and its own, optional ones aside). */
  taskIds: string[];
}

/** The options accepting needs: the company's clock, and what else must happen in the same transaction. */
export interface QuotationAcceptOptions extends Pick<WorkOptions, "now" | "timeZone"> {
  /**
   * Runs inside the acceptance's transaction, after the proof is stored and the job's tasks are made: the platform
   * creates the payment requests and commission there (and optional tasks, with `createJobTasks`' `optionalKeys`), so
   * a failure undoes the acceptance too.
   */
  onAccepted?: (transaction: Kysely<WorkDatabase>, accepted: QuotationAccepted) => Promise<void>;
}
