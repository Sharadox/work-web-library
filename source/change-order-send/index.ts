import type { Kysely } from "kysely";
import { sendApproval } from "@sharadox/work-web-library/approval-send";
import { findChangeOrder } from "@sharadox/work-web-library/change-order-find";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Sends a change order to the client: sends its approval (`sendApproval`). Refuses `change-order-missing` and
 * `approval-not-draft`.
 *
 * @example
 * await sendChangeOrder(database, changeOrderId);
 */
export async function sendChangeOrder(database: Kysely<WorkDatabase>, changeOrderId: string): Promise<void> {
  const { approvalId } = await findChangeOrder(database, changeOrderId);
  await sendApproval(database, approvalId);
}
