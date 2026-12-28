// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { QuotationClientView } from "@sharadox/work-web-library/quotation-client-view";
import type { QuotationClientViewProperties } from "@sharadox/work-web-library/quotation-client-view/type";
import type { Quotation, QuotationLine } from "@sharadox/work-web-library/quotation-read/type";

// next/link prefetches what it links to; the prefetch setting each link was given is kept to be checked.
const linkPrefetch = vi.hoisted(() => new Map<string, unknown>());
vi.mock("next/link", async (importOriginal) => {
  const { default: Link } = await importOriginal<typeof import("next/link")>();
  return {
    default: (properties: Parameters<typeof Link>[0]) => {
      linkPrefetch.set(String(properties.href), properties.prefetch);
      return <Link {...properties} />;
    },
  };
});

afterEach(cleanup);

const euro = (amount: number) => ({ amount, currency: "EUR" });
const line = (id: string, description: string, discount = 0): QuotationLine => ({
  id,
  position: 0,
  itemId: id,
  description,
  quantity: "2.000",
  unit: "meter",
  unitAmount: euro(5_000),
  amount: euro(10_000),
  discounts: discount ? [{ description: "Sale", amount: euro(discount) }] : [],
  discount: euro(discount),
  jobDiscount: euro(0),
  net: euro(10_000 - discount),
  taxBasisPoints: 2300,
  tax: euro(2_300),
  total: euro(12_300),
});
const QUOTATION = {
  id: "quotation",
  jobId: "job",
  clientPartyId: "client",
  version: 1,
  number: "ORC-2027-0001",
  validUntil: "2027-01-31",
  state: "sent",
  createdAt: new Date("2027-01-01T00:00:00Z"),
  amount: euro(20_000),
  discount: euro(1_000),
  jobDiscount: euro(0),
  net: euro(19_000),
  tax: euro(4_370),
  total: euro(23_370),
  lines: [line("fabric", "Curtain fabric", 1_000), line("rail", "Rail")],
  discounts: [],
  taxes: [{ basisPoints: 2300, net: euro(19_000), tax: euro(4_370), total: euro(23_370) }],
  file: null,
  terms: null,
  facts: { sentAt: new Date(), acceptedAt: null, declinedAt: null, withdrawnAt: null, expiredAt: null },
  declineReason: null,
  viewedCount: 1,
  lastViewedAt: null,
  acceptance: null,
} satisfies Quotation;
const actions = () => ({ onAccept: vi.fn(async () => null), onDecline: vi.fn(async () => null) });
const view = (properties: Partial<QuotationClientViewProperties> & ReturnType<typeof actions>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <QuotationClientView
      locale="en"
      quotation={Promise.resolve(QUOTATION)}
      termsHref="/en/terms/2027"
      pdfHref="/en/quotation/quotation.pdf"
      {...properties}
    />
  </ToastProvider>
);

test("while on its way, its card and a skeleton", () => {
  render(view({ ...actions(), quotation: new Promise(() => {}) }));
  expect(screen.getByRole("heading", { name: "Quotation" })).toBeTruthy();
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
});

test("shows the lines, their discounts, the VAT, the totals, the validity, the terms and the PDF", async () => {
  await act(async () => render(view(actions())));
  expect(screen.getByRole("heading", { name: "Quotation ORC-2027-0001" })).toBeTruthy();
  expect(screen.getByText("Valid Until 31 January 2027")).toBeTruthy();
  const fabric = within(screen.getByText("Curtain fabric").closest("tr")!);
  expect(fabric.getByText("2 m")).toBeTruthy();
  expect(fabric.getByText("€50.00")).toBeTruthy();
  expect(fabric.getByText("Sale −€10.00")).toBeTruthy();
  expect(fabric.getByText("23%")).toBeTruthy();
  expect(screen.getByText("Total").nextSibling!.textContent).toBe("€233.70");
  expect(screen.getByRole("link", { name: "Terms and Conditions" }).getAttribute("href")).toBe("/en/terms/2027");
  expect(screen.getByRole("link", { name: "Download PDF" }).getAttribute("target")).toBe("_blank");
});

test("its heading names the document as told before its number (its code, where numbers carry the code)", async () => {
  await act(async () =>
    render(view({ ...actions(), quotation: Promise.resolve({ ...QUOTATION, number: "2027/1" }), documentName: "OR" })),
  );
  expect(screen.getByRole("heading", { name: "OR 2027/1" })).toBeTruthy();
});

test("the PDF and the terms are files on another origin, so their links never prefetch them", async () => {
  linkPrefetch.clear();
  await act(async () => render(view(actions())));
  expect(linkPrefetch.get("/en/quotation/quotation.pdf")).toBe(false);
  expect(linkPrefetch.get("/en/terms/2027")).toBe(false);
});

test("accepting needs the name and the terms, and then shows the quotation accepted", async () => {
  const given = actions();
  given.onAccept.mockResolvedValueOnce({ reason: "quotation-expired" } as never);
  await act(async () => render(view(given)));
  const accept = screen.getByRole("button", { name: "Accept" }) as HTMLButtonElement;
  expect(accept.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Your Full Name"), { target: { value: "  Ana Silva " } });
  expect(accept.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText("I have read and accept the terms and conditions."));
  fireEvent.click(screen.getByLabelText("Start the work before the withdrawal period ends."));
  expect(accept.disabled).toBe(false);
  await act(async () => fireEvent.click(accept));
  expect(given.onAccept).toHaveBeenCalledWith({ typedName: "Ana Silva", earlyStart: true });
  expect(screen.getByText("This quotation has expired.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Accept" })).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Accept" })));
  expect(screen.getByText("Quotation accepted. Thank you.")).toBeTruthy();
  expect(screen.getByText("Accepted")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
});

test("declining asks for an optional reason; Cancel changes nothing", async () => {
  const given = actions();
  await act(async () => render(view(given)));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Decline" })));
  const dialog = within(screen.getByRole("dialog", { name: "Decline the Quotation" }));
  await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Cancel" })));
  expect(given.onDecline).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Decline" })[0]!));
  await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Decline" })));
  expect(given.onDecline).toHaveBeenCalledWith(null);
  expect(screen.getByText("Declined")).toBeTruthy();
  cleanup();
  const again = actions();
  again.onDecline.mockResolvedValueOnce({ reason: "quotation-not-sent" } as never);
  await act(async () => render(view(again)));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Decline" })));
  const second = within(screen.getByRole("dialog", { name: "Decline the Quotation" }));
  fireEvent.change(second.getByLabelText("Reason (Optional)"), { target: { value: "Too dear" } });
  await act(async () => fireEvent.click(second.getByRole("button", { name: "Decline" })));
  expect(again.onDecline).toHaveBeenCalledWith("Too dear");
  expect(screen.getByText("This quotation can't be answered now.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Accept" })).toBeTruthy();
  await act(async () =>
    fireEvent(screen.getByRole("dialog", { name: "Decline the Quotation" }), new Event("cancel", { cancelable: true })),
  );
});

test("an answered quotation, in Portuguese, can't be answered again and has no PDF link without one", async () => {
  const accepted = {
    ...QUOTATION,
    state: "accepted" as const,
    discount: euro(0),
    facts: { ...QUOTATION.facts, acceptedAt: new Date("2027-01-04T10:00:00Z") },
  };
  await act(async () =>
    render(view({ ...actions(), locale: "pt", pdfHref: undefined, quotation: Promise.resolve(accepted) })),
  );
  expect(screen.getByText("Aceite")).toBeTruthy();
  expect(screen.getByText("Aceitou este orçamento a 4 de janeiro de 2027.")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByRole("link", { name: "Descarregar PDF" })).toBeNull();
});

test("a closed quotation says how it ended and on which day, in English and Portuguese", async () => {
  const facts = { ...QUOTATION.facts, sentAt: new Date("2027-01-02T10:00:00Z") };
  const cases = [
    [
      "en",
      "accepted",
      { acceptedAt: new Date("2027-01-04T10:00:00Z") },
      "You accepted this quotation on 4 January 2027.",
    ],
    [
      "pt",
      "accepted",
      { acceptedAt: new Date("2027-01-04T10:00:00Z") },
      "Aceitou este orçamento a 4 de janeiro de 2027.",
    ],
    [
      "en",
      "declined",
      { declinedAt: new Date("2027-01-05T10:00:00Z") },
      "You declined this quotation on 5 January 2027.",
    ],
    [
      "pt",
      "declined",
      { declinedAt: new Date("2027-01-05T10:00:00Z") },
      "Recusou este orçamento a 5 de janeiro de 2027.",
    ],
    [
      "en",
      "withdrawn",
      { withdrawnAt: new Date("2027-01-06T10:00:00Z") },
      "This quotation was withdrawn on 6 January 2027.",
    ],
    [
      "pt",
      "withdrawn",
      { withdrawnAt: new Date("2027-01-06T10:00:00Z") },
      "Este orçamento foi retirado a 6 de janeiro de 2027.",
    ],
    ["en", "expired", { expiredAt: new Date("2027-02-01T00:00:00Z") }, "This quotation expired on 1 February 2027."],
    [
      "pt",
      "expired",
      { expiredAt: new Date("2027-02-01T00:00:00Z") },
      "Este orçamento expirou a 1 de fevereiro de 2027.",
    ],
  ] as const;
  for (const [locale, state, fact, sentence] of cases) {
    const closed = { ...QUOTATION, state, facts: { ...facts, ...fact } };
    await act(async () => render(view({ ...actions(), locale, quotation: Promise.resolve(closed) })));
    expect(screen.getByText(sentence)).toBeTruthy();
    cleanup();
  }
  // A fact sent as JSON (its ISO text) reads the same; one not known says only how it ended.
  const json = { ...QUOTATION, state: "accepted", facts: { ...facts, acceptedAt: "2027-01-04T10:00:00.000Z" } };
  await act(async () => render(view({ ...actions(), quotation: Promise.resolve(json as never) })));
  expect(screen.getByText("You accepted this quotation on 4 January 2027.")).toBeTruthy();
  cleanup();
  const draft = { ...QUOTATION, state: "draft" as const };
  await act(async () => render(view({ ...actions(), quotation: Promise.resolve(draft) })));
  expect(screen.getByText("This quotation can no longer be answered.")).toBeTruthy();
});

test("accepted here, it says so with today's date", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-09T12:00:00Z") });
  try {
    await act(async () => render(view(actions())));
    fireEvent.change(screen.getByLabelText("Your Full Name"), { target: { value: "Ana Silva" } });
    fireEvent.click(screen.getByLabelText("I have read and accept the terms and conditions."));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Accept" })));
    expect(screen.getByText("You accepted this quotation on 9 January 2027.")).toBeTruthy();
  } finally {
    vi.useRealTimers();
  }
});

test("without terms of its own or a terms page, no terms link (never one to nowhere)", async () => {
  await act(async () => render(view({ ...actions(), termsHref: undefined })));
  expect(screen.queryByRole("link", { name: "Terms and Conditions" })).toBeNull();
  expect(screen.getByRole("link", { name: "Download PDF" })).toBeTruthy();
});

test("a refusal the application already put in words is shown as it is", async () => {
  const given = actions();
  given.onAccept.mockResolvedValueOnce({ reason: "Please confirm it's you first, then try again." } as never);
  await act(async () => render(view(given)));
  fireEvent.change(screen.getByLabelText("Your Full Name"), { target: { value: "Ana Silva" } });
  fireEvent.click(screen.getByLabelText("I have read and accept the terms and conditions."));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Accept" })));
  expect(screen.getByText("Please confirm it's you first, then try again.")).toBeTruthy();
});
