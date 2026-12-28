import { expect, test } from "vitest";
import {
  checkQuotationTransition,
  QUOTATION_STATES,
  QUOTATION_TRANSITIONS,
  readQuotationState,
} from "@sharadox/work-web-library/quotation-state";

const NONE = { sent: false, accepted: false, declined: false, expired: false, withdrawn: false };

test("a quotation's state follows its facts, a withdrawal first", () => {
  expect(readQuotationState(NONE)).toBe("draft");
  expect(readQuotationState({ ...NONE, sent: true })).toBe("sent");
  expect(readQuotationState({ ...NONE, sent: true, accepted: true })).toBe("accepted");
  expect(readQuotationState({ ...NONE, sent: true, declined: true })).toBe("declined");
  expect(readQuotationState({ ...NONE, sent: true, expired: true })).toBe("expired");
  expect(readQuotationState({ ...NONE, withdrawn: true })).toBe("withdrawn");
  expect(readQuotationState({ ...NONE, sent: true, expired: true, withdrawn: true })).toBe("withdrawn");
  expect(checkQuotationTransition("expired", "withdraw")).toBe("quotation-not-open");
});

test("each transition is allowed only from its states, and refused with the reason", () => {
  expect(QUOTATION_TRANSITIONS).toEqual({
    send: ["draft"],
    accept: ["sent"],
    decline: ["sent"],
    expire: ["sent"],
    withdraw: ["draft", "sent"],
    extend: ["expired"],
  });
  for (const [transition, from] of Object.entries(QUOTATION_TRANSITIONS))
    for (const state of QUOTATION_STATES)
      expect(checkQuotationTransition(state, transition as keyof typeof QUOTATION_TRANSITIONS) === null).toBe(
        (from as readonly string[]).includes(state),
      );
  expect(checkQuotationTransition("sent", "send")).toBe("quotation-not-draft");
  expect(checkQuotationTransition("expired", "accept")).toBe("quotation-not-sent");
  expect(checkQuotationTransition("draft", "decline")).toBe("quotation-not-sent");
  expect(checkQuotationTransition("accepted", "expire")).toBe("quotation-not-sent");
  expect(checkQuotationTransition("sent", "extend")).toBe("quotation-not-expired");
  expect(checkQuotationTransition("accepted", "withdraw")).toBe("quotation-not-open");
});
