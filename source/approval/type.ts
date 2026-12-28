import type { ApprovalState } from "@sharadox/work-web-library/approval-state/type";

/** What an approval asks the client about: a material (a fabric), a sample, a design, or a change order's changes. */
export type ApprovalKind = "material" | "sample" | "design" | "change-order";

/** A new approval, a draft until sent. */
export interface ApprovalCreate {
  /** The job it belongs to. */
  jobId: string;
  /** What the client sees as its title (1 to 200 characters, trimmed). */
  title: string;
  /** More words for the client (up to 10,000 characters), or none. */
  description?: string;
  /** Its kind (a change order's approval is made by `createChangeOrder`). */
  kind: ApprovalKind;
  /** The items it concerns, of the same job. */
  itemIds?: readonly string[];
  /** The tasks that wait for it, of the same job. */
  blockedTaskIds?: readonly string[];
}

/** A change to a draft approval: whatever is given replaces what was there (a list as a whole; null removes the description). */
export interface ApprovalUpdate {
  approvalId: string;
  title?: string;
  description?: string | null;
  itemIds?: readonly string[];
  blockedTaskIds?: readonly string[];
}

/** Who approves, as their Account is at that moment, copied into the proof. */
export interface ApprovalPerson {
  name: string;
  identifier: string;
  email: string;
}

/** A client approving a sent approval, with the proof. */
export interface ApprovalApprove {
  approvalId: string;
  /** The approving Account (the live link of the proof). */
  accountId: string;
  /** The Account's Name, Identifier and Email, copied. */
  person: ApprovalPerson;
  /** The request's IP address (up to 64 characters). */
  ipAddress: string;
  /** The request's user agent (cut to 1000 characters). */
  userAgent: string;
}

/** A client rejecting a sent approval, saying why. */
export interface ApprovalReject {
  approvalId: string;
  /** Why (1 to 2000 characters, trimmed). */
  comment: string;
}

/** The proof of an approval. */
export interface ApprovalProof {
  name: string;
  identifier: string;
  email: string;
  /** The approving Account, or null once it is deleted (the copy stays). */
  accountId: string | null;
  ipAddress: string;
  userAgent: string;
  approvedAt: Date;
}

/** An approval as `readApproval` gives it. */
export interface Approval {
  id: string;
  jobId: string;
  title: string;
  description: string | null;
  kind: ApprovalKind;
  state: ApprovalState;
  /** The change order it approves, for a `change-order` approval. */
  changeOrderId: string | null;
  itemIds: string[];
  blockedTaskIds: string[];
  createdAt: Date;
  sentAt: Date | null;
  approvedAt: Date | null;
  rejectedAt: Date | null;
  withdrawnAt: Date | null;
  /** The proof, once approved. */
  approved: ApprovalProof | null;
  /** The client's comment, once rejected. */
  rejected: { comment: string; rejectedAt: Date } | null;
}

/** An approval as lists show it. */
export interface ApprovalSummary {
  id: string;
  jobId: string;
  title: string;
  kind: ApprovalKind;
  state: ApprovalState;
  changeOrderId: string | null;
  createdAt: Date;
}

/** Which approvals `listApprovals` gives: one job's, optionally in one state. */
export interface ApprovalListInput {
  jobId: string;
  state?: ApprovalState;
}
