import { expect, test } from "vitest";
import {
  APPROVAL_STATES,
  APPROVAL_TRANSITIONS,
  checkApprovalTransition,
  readApprovalState,
} from "@sharadox/work-web-library/approval-state";

const NONE = { sent: false, approved: false, rejected: false, withdrawn: false };

test("an approval's state follows its facts, a withdrawal first", () => {
  expect(readApprovalState(NONE)).toBe("draft");
  expect(readApprovalState({ ...NONE, sent: true })).toBe("sent");
  expect(readApprovalState({ ...NONE, sent: true, approved: true })).toBe("approved");
  expect(readApprovalState({ ...NONE, sent: true, rejected: true })).toBe("rejected");
  expect(readApprovalState({ ...NONE, sent: true, withdrawn: true })).toBe("withdrawn");
});

test("approving and rejecting only while sent; withdrawing only while open", () => {
  expect(APPROVAL_TRANSITIONS).toEqual({
    send: ["draft"],
    approve: ["sent"],
    reject: ["sent"],
    withdraw: ["draft", "sent"],
  });
  for (const [transition, from] of Object.entries(APPROVAL_TRANSITIONS))
    for (const state of APPROVAL_STATES)
      expect(checkApprovalTransition(state, transition as keyof typeof APPROVAL_TRANSITIONS) === null).toBe(
        (from as readonly string[]).includes(state),
      );
  expect(checkApprovalTransition("sent", "send")).toBe("approval-not-draft");
  expect(checkApprovalTransition("draft", "approve")).toBe("approval-not-sent");
  expect(checkApprovalTransition("approved", "reject")).toBe("approval-not-sent");
  expect(checkApprovalTransition("rejected", "withdraw")).toBe("approval-not-open");
});
