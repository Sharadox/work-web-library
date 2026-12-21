/** An approval's state, computed from its facts. */
export type ApprovalState = "draft" | "sent" | "approved" | "rejected" | "withdrawn";

/** The facts an approval's state is read from. */
export interface ApprovalFacts {
  /** `approval_sent`. */
  sent: boolean;
  /** `approval_approved`. */
  approved: boolean;
  /** `approval_rejected`. */
  rejected: boolean;
  /** `approval_withdrawn`. */
  withdrawn: boolean;
}

/** What can be done to an approval. */
export type ApprovalTransition = "send" | "approve" | "reject" | "withdraw";

/** Why an approval transition is refused. */
export type ApprovalTransitionRefusal = "approval-not-draft" | "approval-not-sent" | "approval-not-open";
