/** A quotation's state, computed from its facts. */
export type QuotationState = "draft" | "sent" | "accepted" | "declined" | "expired" | "withdrawn";

/** The facts a quotation's state is read from: which of its fact tables have its row. */
export interface QuotationFacts {
  /** `quotation_sent`. */
  sent: boolean;
  /** `quotation_accepted`. */
  accepted: boolean;
  /** `quotation_declined`. */
  declined: boolean;
  /** `quotation_expired`. */
  expired: boolean;
  /** `quotation_withdrawn`. */
  withdrawn: boolean;
}

/** What can be done to a quotation; `extend` undoes an expiry. */
export type QuotationTransition = "send" | "accept" | "decline" | "expire" | "withdraw" | "extend";

/** Why a quotation transition is refused. */
export type QuotationTransitionRefusal =
  "quotation-not-draft" | "quotation-not-sent" | "quotation-not-expired" | "quotation-not-open";
