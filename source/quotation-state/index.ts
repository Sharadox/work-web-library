import type {
  QuotationFacts,
  QuotationState,
  QuotationTransition,
  QuotationTransitionRefusal,
} from "@sharadox/work-web-library/quotation-state/type";

/** Every quotation state. */
export const QUOTATION_STATES = ["draft", "sent", "accepted", "declined", "expired", "withdrawn"] as const;

/** The states each transition is allowed from. */
export const QUOTATION_TRANSITIONS = {
  send: ["draft"],
  accept: ["sent"],
  decline: ["sent"],
  expire: ["sent"],
  withdraw: ["draft", "sent", "expired"],
  extend: ["expired"],
} as const satisfies Record<QuotationTransition, readonly QuotationState[]>;

const REFUSALS: Record<QuotationTransition, QuotationTransitionRefusal> = {
  send: "quotation-not-draft",
  accept: "quotation-not-sent",
  decline: "quotation-not-sent",
  expire: "quotation-not-sent",
  withdraw: "quotation-not-open",
  extend: "quotation-not-expired",
};

/**
 * A quotation's state from its facts: withdrawn, accepted, declined, expired, sent, otherwise draft.
 *
 * @example
 * readQuotationState({ sent: true, accepted: false, declined: false, expired: false, withdrawn: false }); // "sent"
 */
export function readQuotationState({ sent, accepted, declined, expired, withdrawn }: QuotationFacts): QuotationState {
  if (withdrawn) return "withdrawn";
  if (accepted) return "accepted";
  if (declined) return "declined";
  if (expired) return "expired";
  return sent ? "sent" : "draft";
}

/**
 * Whether a transition is allowed from a quotation's state: null when it is, else why not. Accepting also needs the
 * day not after `valid_until`, which the caller checks.
 *
 * @example
 * checkQuotationTransition("expired", "extend"); // null
 * checkQuotationTransition("expired", "accept"); // "quotation-not-sent"
 */
export function checkQuotationTransition(
  state: QuotationState,
  transition: QuotationTransition,
): QuotationTransitionRefusal | null {
  return (QUOTATION_TRANSITIONS[transition] as readonly QuotationState[]).includes(state) ? null : REFUSALS[transition];
}
