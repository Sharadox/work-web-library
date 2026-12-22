// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApprovalView } from "@sharadox/work-web-library/approval-view";
import type { Approval } from "@sharadox/work-web-library/approval/type";
import type { ChangeOrder } from "@sharadox/work-web-library/change-order/type";
import type { ApprovalViewEntry, ApprovalViewProperties } from "@sharadox/work-web-library/approval-view/type";

afterEach(cleanup);

const euro = (amount: number) => ({ amount, currency: "EUR" });
const approval = (id: string, title: string, extra: Partial<Approval> = {}): Approval => ({
  id,
  jobId: "job",
  title,
  description: null,
  kind: "material",
  state: "sent",
  changeOrderId: null,
  itemIds: [],
  blockedTaskIds: [],
  createdAt: new Date(),
  sentAt: new Date(),
  approvedAt: null,
  rejectedAt: null,
  withdrawnAt: null,
  approved: null,
  rejected: null,
  ...extra,
});
const CHANGE_ORDER: ChangeOrder = {
  id: "change",
  jobId: "job",
  number: 1,
  approvalId: "change-approval",
  title: "Second window",
  state: "sent",
  applied: false,
  addedItems: [
    {
      itemId: "new",
      itemTypeId: "curtain",
      description: "Bedroom curtain",
      quantity: 2,
      unitAmount: euro(4_000),
      manual: false,
      lineAmount: euro(8_000),
    },
  ],
  removedItems: [{ itemId: "old", description: "Rail", quantity: 1, unitAmount: euro(2_000), lineAmount: euro(2_000) }],
  repricedItems: [
    {
      itemId: "fabric",
      description: "Fabric",
      quantity: 1,
      unitAmountBefore: euro(1_000),
      unitAmountAfter: euro(1_500),
      lineAmountBefore: euro(1_000),
      lineAmountAfter: euro(1_500),
    },
  ],
  totalBefore: euro(12_300),
  totalAfter: euro(19_065),
  difference: euro(6_765),
};
const ENTRIES: ApprovalViewEntry[] = [
  { approval: approval("fabric-approval", "Fabric choice", { description: "Linen, natural" }), changeOrder: null },
  {
    approval: approval("change-approval", "Second window", { kind: "change-order", changeOrderId: "change" }),
    changeOrder: CHANGE_ORDER,
  },
  { approval: approval("draft", "Design", { kind: "design", state: "draft" }), changeOrder: null },
];
const view = (properties: Partial<ApprovalViewProperties> = {}) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <ApprovalView locale="en" approvals={Promise.resolve(ENTRIES)} {...properties} />
  </ToastProvider>
);
const card = (name: string) => within(screen.getByRole("heading", { name }).closest("article")!);

test("while on its way, its heading and a skeleton", () => {
  render(view({ approvals: new Promise(() => {}) }));
  expect(screen.getByRole("heading", { name: "Approvals" })).toBeTruthy();
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
});

test("shows each approval's kind, state and description, and a change order's items and totals", async () => {
  await act(async () => render(view()));
  expect(card("Fabric choice").getByText("Material")).toBeTruthy();
  expect(card("Fabric choice").getByText("Waiting for the Client")).toBeTruthy();
  expect(card("Fabric choice").getByText("Linen, natural")).toBeTruthy();
  const change = card("Second window");
  expect(change.getByText("Change Order")).toBeTruthy();
  expect(change.getByText("Bedroom curtain")).toBeTruthy();
  expect(change.getByText("2 × €40.00 = €80.00")).toBeTruthy();
  expect(change.getByText("Rail")).toBeTruthy();
  expect(change.getByText("€10.00 → €15.00")).toBeTruthy();
  expect(change.getByText("Total Before").nextSibling!.textContent).toBe("€123.00");
  expect(change.getByText("Total After").nextSibling!.textContent).toBe("€190.65");
  expect(change.getByText("Difference").nextSibling!.textContent).toBe("+€67.65");
  expect(screen.queryByRole("button")).toBeNull();
});

test("the client approves at once, and it goes back when refused", async () => {
  const onApprove = vi.fn(async () => ({ reason: "approval-not-sent" }) as { reason: string } | null);
  await act(async () => render(view({ onApprove, onReject: vi.fn(async () => null) })));
  await act(async () => fireEvent.click(card("Fabric choice").getByRole("button", { name: "Approve" })));
  expect(onApprove).toHaveBeenCalledWith("fabric-approval");
  expect(screen.getByText("This approval can't be answered now.")).toBeTruthy();
  expect(card("Fabric choice").getByText("Waiting for the Client")).toBeTruthy();
  onApprove.mockResolvedValueOnce(null);
  await act(async () => fireEvent.click(card("Fabric choice").getByRole("button", { name: "Approve" })));
  expect(card("Fabric choice").getByText("Approved")).toBeTruthy();
  expect(card("Fabric choice").queryByRole("button")).toBeNull();
  expect(card("Design").queryByRole("button")).toBeNull();
});

test("rejecting asks why; Cancel and Escape change nothing", async () => {
  const onReject = vi.fn(async () => null);
  await act(async () => render(view({ onApprove: vi.fn(async () => null), onReject })));
  await act(async () => fireEvent.click(card("Second window").getByRole("button", { name: "Reject" })));
  const dialog = within(screen.getByRole("dialog", { name: "Reject the Approval" }));
  await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Cancel" })));
  await act(async () => fireEvent.click(card("Second window").getByRole("button", { name: "Reject" })));
  await act(async () =>
    fireEvent(screen.getByRole("dialog", { name: "Reject the Approval" }), new Event("cancel", { cancelable: true })),
  );
  expect(onReject).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(card("Second window").getByRole("button", { name: "Reject" })));
  fireEvent.change(dialog.getByLabelText("Why?"), { target: { value: "Too dear" } });
  await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Reject" })));
  expect(onReject).toHaveBeenCalledWith("change-approval", "Too dear");
  expect(card("Second window").getByText("Rejected")).toBeTruthy();
});

test("the staff send a draft and withdraw a sent one", async () => {
  const onSend = vi.fn(async () => null);
  const onWithdraw = vi.fn(async () => null);
  await act(async () => render(view({ onSend, onWithdraw })));
  await act(async () => fireEvent.click(card("Design").getByRole("button", { name: "Send to Client" })));
  expect(onSend).toHaveBeenCalledWith("draft");
  expect(card("Design").getByText("Waiting for the Client")).toBeTruthy();
  await act(async () => fireEvent.click(card("Fabric choice").getByRole("button", { name: "Withdraw" })));
  expect(onWithdraw).toHaveBeenCalledWith("fabric-approval");
  expect(card("Fabric choice").getByText("Withdrawn")).toBeTruthy();
  expect(card("Fabric choice").queryByRole("button")).toBeNull();
});

test("unknown totals and a lower total, in Portuguese; no approvals says so", async () => {
  const lower = {
    ...CHANGE_ORDER,
    addedItems: [],
    repricedItems: [],
    totalBefore: null,
    totalAfter: euro(10_000),
    difference: null,
  };
  const cheaper = { ...CHANGE_ORDER, addedItems: [], removedItems: [], difference: euro(-2_000) };
  await act(async () =>
    render(
      view({
        locale: "pt",
        approvals: Promise.resolve([
          { approval: approval("a", "Menos"), changeOrder: lower },
          { approval: approval("b", "Mais barato"), changeOrder: cheaper },
          { approval: approval("c", "Igual"), changeOrder: { ...cheaper, difference: euro(0) } },
        ]),
      }),
    ),
  );
  expect(card("Menos").getByText("Total Antes").nextSibling!.textContent).toBe("Ainda por saber");
  expect(card("Menos").getByText("Diferença").nextSibling!.textContent).toBe("Ainda por saber");
  expect(card("Mais barato").getByText("Diferença").nextSibling!.textContent).toMatch(/^−20,00\s€$/u);
  expect(card("Igual").getByText("Diferença").nextSibling!.textContent).toMatch(/^0,00\s€$/u);
  cleanup();
  await act(async () => render(view({ approvals: Promise.resolve([]) })));
  expect(screen.getByRole("heading", { name: "No Approvals" })).toBeTruthy();
});

test("for the client: never a draft or a withdrawn one, and what waits is waiting for their answer", async () => {
  const approvals = Promise.resolve([
    ...ENTRIES,
    { approval: approval("old", "Old sample", { kind: "sample", state: "withdrawn" }), changeOrder: null },
    { approval: approval("done", "Lining", { state: "approved" }), changeOrder: null },
  ]);
  await act(async () => render(view({ approvals, audience: "client" })));
  expect(screen.queryByRole("heading", { name: "Design" })).toBeNull();
  expect(screen.queryByRole("heading", { name: "Old sample" })).toBeNull();
  expect(card("Fabric choice").getByText("Waiting for Your Answer")).toBeTruthy();
  expect(card("Lining").getByText("Approved")).toBeTruthy();
  cleanup();
  await act(async () => render(view({ audience: "client", locale: "pt", approvals: Promise.resolve([ENTRIES[2]!]) })));
  expect(screen.getByText("Sem Aprovações")).toBeTruthy();
  expect(
    screen.getByText("O que lhe pedirmos para aprovar (materiais, amostras, desenhos, alterações) aparece aqui."),
  ).toBeTruthy();
});
