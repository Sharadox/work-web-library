import { z } from "zod";
import { APPROVAL_COMMENT_MAXIMUM_LENGTH, APPROVAL_KINDS } from "@sharadox/work-web-library/approval";
import { approveApproval } from "@sharadox/work-web-library/approval-approve";
import { createApproval } from "@sharadox/work-web-library/approval-create";
import { listApprovals } from "@sharadox/work-web-library/approval-list";
import { readApproval } from "@sharadox/work-web-library/approval-read";
import { rejectApproval } from "@sharadox/work-web-library/approval-reject";
import { sendApproval } from "@sharadox/work-web-library/approval-send";
import { APPROVAL_STATES } from "@sharadox/work-web-library/approval-state";
import { updateApproval } from "@sharadox/work-web-library/approval-update";
import { withdrawApproval } from "@sharadox/work-web-library/approval-withdraw";
import { createChangeOrder } from "@sharadox/work-web-library/change-order-create";
import { readChangeOrder } from "@sharadox/work-web-library/change-order-read";
import { sendChangeOrder } from "@sharadox/work-web-library/change-order-send";
import { updateChangeOrder } from "@sharadox/work-web-library/change-order-update";
import {
  DESCRIPTION_MAXIMUM_LENGTH,
  NOTE_MAXIMUM_LENGTH,
  QUANTITY_MAXIMUM,
  TITLE_MAXIMUM_LENGTH,
} from "@sharadox/work-web-library/work";
import { declareOperation } from "@sharadox/work-web-library/work-operation";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { ChangeOrderApplyOptions } from "@sharadox/work-web-library/change-order/type";
import type { WorkOperation } from "@sharadox/work-web-library/work-operation/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

const id = z.uuid();
const text = (maximum: number) => z.string().max(maximum * 2);
const list = <Item extends z.ZodType>(item: Item) => z.array(item).max(100);
const state = z.enum(APPROVAL_STATES);
const kind = z.enum(APPROVAL_KINDS);
const amount = z.number().int().min(0);
const money = z.object({ amount: z.number().int(), currency: z.string() });
const quantity = z.number().positive().max(QUANTITY_MAXIMUM);
const none = z.null();

const summary = z.object({
  id,
  jobId: id,
  title: z.string(),
  kind,
  state,
  changeOrderId: id.nullable(),
  createdAt: z.date(),
});
const approval = summary.extend({
  description: z.string().nullable(),
  itemIds: z.array(id),
  blockedTaskIds: z.array(id),
  sentAt: z.date().nullable(),
  approvedAt: z.date().nullable(),
  rejectedAt: z.date().nullable(),
  withdrawnAt: z.date().nullable(),
  approved: z
    .object({
      name: z.string(),
      identifier: z.string(),
      email: z.string(),
      accountId: id.nullable(),
      ipAddress: z.string(),
      userAgent: z.string(),
      approvedAt: z.date(),
    })
    .nullable(),
  rejected: z.object({ comment: z.string(), rejectedAt: z.date() }).nullable(),
});
const changes = {
  addItems: list(
    z.object({
      itemTypeId: id,
      description: text(DESCRIPTION_MAXIMUM_LENGTH),
      quantity,
      unitAmount: amount.optional(),
    }),
  ).optional(),
  removeItemIds: list(id).optional(),
  priceChanges: list(z.object({ itemId: id, unitAmount: amount })).optional(),
};
const line = { itemId: id, description: z.string(), quantity: z.number() };
const changeOrder = z.object({
  id,
  jobId: id,
  number: z.number().int(),
  approvalId: id,
  title: z.string(),
  state,
  applied: z.boolean(),
  addedItems: z.array(z.object({ ...line, itemTypeId: id, unitAmount: money, manual: z.boolean(), lineAmount: money })),
  removedItems: z.array(z.object({ ...line, unitAmount: money, lineAmount: money })),
  repricedItems: z.array(
    z.object({
      ...line,
      unitAmountBefore: money,
      unitAmountAfter: money,
      lineAmountBefore: money,
      lineAmountAfter: money,
    }),
  ),
  totalBefore: money,
  totalAfter: money,
  difference: money,
});

/**
 * The approval and change order operations, each declared once for an application's operation registry (its API
 * routes, server actions, OpenAPI and `llms.txt`): `approval-list`, `approval-read`, `approval-create`,
 * `approval-update`, `approval-send`, `approval-withdraw`, `approval-approve`, `approval-reject`,
 * `change-order-create`, `change-order-read`, `change-order-update` and `change-order-send`. Each names the way of
 * the Action it needs: staff's `approval` Action, or for approving and rejecting a client's `own-work` (the
 * application checks the approval is of the signed-in client's job, and fills `accountId`, `person`, `ipAddress` and
 * `userAgent` from the session and the request, never from the body). A `WorkRefusal` is answered as a refusal
 * (`{ "refused": reason }`). `options` gives the currency the change order amounts are in, and `onApplied` (what
 * approving a change order does besides its own tables: tasks, payment requests, commissions).
 *
 * @example
 * const operations = createApprovalOperations({ ...workOptions, onApplied });
 * const approve = operations["approval-approve"];
 * await approve.run(database, approve.input.parse({ approvalId, ...fromSession }));
 */
export function createApprovalOperations(options: Pick<WorkOptions, "currency"> & ChangeOrderApplyOptions) {
  return {
    "approval-list": declareOperation({
      name: "approval-list",
      way: "read",
      description:
        "Lists a job's approvals (materials, samples, designs, change orders), oldest first, optionally in one state.",
      input: z.object({ jobId: id, state: state.optional() }),
      output: z.array(summary),
      run: (database, input) => listApprovals(database, input),
    }),
    "approval-read": declareOperation({
      name: "approval-read",
      way: "read",
      description:
        "Reads one approval: its kind, state, description, items, the tasks waiting for it, its change order, when it was sent and answered, the proof once approved and the comment once rejected.",
      input: z.object({ approvalId: id }),
      output: approval,
      run: async (database, { approvalId }) => {
        const found = await readApproval(database, approvalId);
        if (!found) throw new WorkRefusal("approval-missing");
        return found;
      },
    }),
    "approval-create": declareOperation({
      name: "approval-create",
      way: "create",
      description:
        "Creates a draft approval of a job for the client (a material, a sample or a design), with the items it concerns and the tasks that wait for it; change orders make their own.",
      input: z.object({
        jobId: id,
        title: text(TITLE_MAXIMUM_LENGTH),
        description: text(NOTE_MAXIMUM_LENGTH).optional(),
        kind: z.enum(["material", "sample", "design"]),
        itemIds: list(id).optional(),
        blockedTaskIds: list(id).optional(),
      }),
      output: z.object({ approvalId: id }),
      run: async (database, input) => ({ approvalId: await createApproval(database, input) }),
    }),
    "approval-update": declareOperation({
      name: "approval-update",
      way: "write",
      description:
        "Changes a draft approval: each value given replaces the old one (lists as a whole; null removes the description); anything left out stays.",
      input: z.object({
        approvalId: id,
        title: text(TITLE_MAXIMUM_LENGTH).optional(),
        description: text(NOTE_MAXIMUM_LENGTH).nullable().optional(),
        itemIds: list(id).optional(),
        blockedTaskIds: list(id).optional(),
      }),
      output: none,
      run: async (database, input) => {
        await updateApproval(database, input);
        return null;
      },
    }),
    "approval-send": declareOperation({
      name: "approval-send",
      way: "write",
      description: "Sends a draft approval to the client, who can answer it from then on.",
      input: z.object({ approvalId: id }),
      output: none,
      run: async (database, { approvalId }) => {
        await sendApproval(database, approvalId);
        return null;
      },
    }),
    "approval-withdraw": declareOperation({
      name: "approval-withdraw",
      way: "write",
      description:
        "Withdraws a draft or sent approval: it is no longer asked and stops blocking tasks; a change order's added items are deleted.",
      input: z.object({ approvalId: id }),
      output: none,
      run: async (database, { approvalId }) => {
        await withdrawApproval(database, approvalId);
        return null;
      },
    }),
    "approval-approve": declareOperation({
      name: "approval-approve",
      way: "write",
      description:
        "The client approves a sent approval, keeping the proof (who, from where, when); a change order's approval applies the change order at once.",
      input: z.object({
        approvalId: id,
        accountId: id,
        person: z.object({ name: text(200), identifier: text(200), email: text(320) }),
        ipAddress: text(64),
        userAgent: z.string().max(10_000),
      }),
      output: none,
      run: async (database, input) => {
        await approveApproval(database, input, options);
        return null;
      },
    }),
    "approval-reject": declareOperation({
      name: "approval-reject",
      way: "write",
      description: "The client rejects a sent approval, saying why; a change order's added items are deleted.",
      input: z.object({ approvalId: id, comment: text(APPROVAL_COMMENT_MAXIMUM_LENGTH) }),
      output: none,
      run: async (database, input) => {
        await rejectApproval(database, input);
        return null;
      },
    }),
    "change-order-create": declareOperation({
      name: "change-order-create",
      way: "create",
      description:
        "Creates a change order of an accepted job: items to add, items to remove and new unit prices, with its draft approval; nothing changes the job until the client approves it.",
      input: z.object({ jobId: id, title: text(TITLE_MAXIMUM_LENGTH).optional(), ...changes }),
      output: z.object({ changeOrderId: id, number: z.number().int(), approvalId: id }),
      run: (database, input) => createChangeOrder(database, input),
    }),
    "change-order-read": declareOperation({
      name: "change-order-read",
      way: "read",
      description:
        "Reads one change order: its items added and removed, its new prices, and the sum of the job's lines before and after it.",
      input: z.object({ changeOrderId: id }),
      output: changeOrder,
      run: async (database, { changeOrderId }) => {
        const found = await readChangeOrder(database, changeOrderId, options);
        if (!found) throw new WorkRefusal("change-order-missing");
        return found;
      },
    }),
    "change-order-update": declareOperation({
      name: "change-order-update",
      way: "write",
      description:
        "Changes a change order while its approval is a draft: each list given replaces the old one; one left out stays.",
      input: z.object({ changeOrderId: id, title: text(TITLE_MAXIMUM_LENGTH).optional(), ...changes }),
      output: none,
      run: async (database, input) => {
        await updateChangeOrder(database, input);
        return null;
      },
    }),
    "change-order-send": declareOperation({
      name: "change-order-send",
      way: "write",
      description: "Sends a draft change order to the client for approval.",
      input: z.object({ changeOrderId: id }),
      output: none,
      run: async (database, { changeOrderId }) => {
        await sendChangeOrder(database, changeOrderId);
        return null;
      },
    }),
  } satisfies Record<string, WorkOperation>;
}
