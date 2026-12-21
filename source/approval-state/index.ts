import type {
  ApprovalFacts,
  ApprovalState,
  ApprovalTransition,
  ApprovalTransitionRefusal,
} from "@sharadox/work-web-library/approval-state/type";

/** Every approval state. */
export const APPROVAL_STATES = ["draft", "sent", "approved", "rejected", "withdrawn"] as const;

/** The states each transition is allowed from. */
export const APPROVAL_TRANSITIONS = {
  send: ["draft"],
  approve: ["sent"],
  reject: ["sent"],
  withdraw: ["draft", "sent"],
} as const satisfies Record<ApprovalTransition, readonly ApprovalState[]>;

const REFUSALS: Record<ApprovalTransition, ApprovalTransitionRefusal> = {
  send: "approval-not-draft",
  approve: "approval-not-sent",
  reject: "approval-not-sent",
  withdraw: "approval-not-open",
};

/**
 * An approval's state from its facts: withdrawn, approved, rejected, sent, otherwise draft.
 *
 * @example
 * readApprovalState({ sent: true, approved: true, rejected: false, withdrawn: false }); // "approved"
 */
export function readApprovalState({ sent, approved, rejected, withdrawn }: ApprovalFacts): ApprovalState {
  if (withdrawn) return "withdrawn";
  if (approved) return "approved";
  if (rejected) return "rejected";
  return sent ? "sent" : "draft";
}

/**
 * Whether a transition is allowed from an approval's state: null when it is, else why not.
 *
 * @example
 * checkApprovalTransition("sent", "approve"); // null
 * checkApprovalTransition("draft", "approve"); // "approval-not-sent"
 */
export function checkApprovalTransition(
  state: ApprovalState,
  transition: ApprovalTransition,
): ApprovalTransitionRefusal | null {
  return (APPROVAL_TRANSITIONS[transition] as readonly ApprovalState[]).includes(state) ? null : REFUSALS[transition];
}
