import type { ScreenAnswer } from "@sharadox/interface-web-library/screen-action/type";
import type { Approval } from "@sharadox/work-web-library/approval/type";
import type { ChangeOrder } from "@sharadox/work-web-library/change-order/type";
import type { WorkLocale } from "@sharadox/work-web-library/work-words/type";

/** An approval, with its change order when it is one (`readChangeOrder`). */
export interface ApprovalViewEntry {
  approval: Approval;
  changeOrder: ChangeOrder | null;
}

export interface ApprovalViewProperties {
  locale: WorkLocale;
  /** A job's approvals, on their way (`listApprovals`, with `readChangeOrder` for change orders). */
  approvals: Promise<ApprovalViewEntry[]>;
  /**
   * Who reads it: `staff` (every approval, as it is) or `client` (never a draft nor a withdrawn one, and what waits
   * is waiting for their answer). `staff` unless told.
   */
  audience?: "staff" | "client";
  /** The client's answers to a sent approval (the proof from the trusted context); without them, no answer buttons. */
  onApprove?: (approvalId: string) => Promise<ScreenAnswer>;
  onReject?: (approvalId: string, comment: string) => Promise<ScreenAnswer>;
  /** The staff's actions: send a draft to the client, withdraw a draft or sent one; without them, no such buttons. */
  onSend?: (approvalId: string) => Promise<ScreenAnswer>;
  onWithdraw?: (approvalId: string) => Promise<ScreenAnswer>;
}
