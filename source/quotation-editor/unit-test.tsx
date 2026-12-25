// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { compileString } from "sass";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { QuotationEditor } from "@sharadox/work-web-library/quotation-editor";
import type { Item } from "@sharadox/work-web-library/item-select/type";
import type { JobTotals } from "@sharadox/work-web-library/job-total-calculate/type";
import type { QuotationEditorProperties } from "@sharadox/work-web-library/quotation-editor/type";

afterEach(cleanup);

const euro = (amount: number) => ({ amount, currency: "EUR" });
const item = (id: string, description: string, unitPrice: number | null): Item => ({
  id,
  jobId: "job",
  itemType: "curtain",
  position: 0,
  description,
  quantity: 2,
  unit: "meter",
  unitPrice: unitPrice === null ? null : euro(unitPrice),
  taxRate: { identifier: "normal", basisPoints: 2300 },
  priceManual: false,
  canceled: false,
  pendingChange: false,
  labelCode: null,
  discounts: [],
});
const TOTALS = {
  jobId: "job",
  currency: "EUR",
  pricesIncludeTax: false,
  lines: [],
  discounts: [],
  amount: euro(10_000),
  discount: euro(0),
  jobDiscount: euro(1_000),
  net: euro(9_000),
  tax: euro(2_070),
  total: euro(11_070),
  taxes: [{ basisPoints: 2300, net: euro(9_000), tax: euro(2_070), total: euro(11_070) }],
} satisfies JobTotals;
const actions = () => ({
  onItemAdd: vi.fn(async () => null),
  onItemRemove: vi.fn(async () => null),
  onPriceSet: vi.fn(async () => null),
  onDiscountAdd: vi.fn(async () => null),
  onDiscountRemove: vi.fn(async () => null),
  onSend: vi.fn(async () => null),
});
const ITEMS = [item("fabric", "Curtain fabric", 5_000), item("rail", "Rail", null)];
const DISCOUNTS = [{ id: "loyal", description: "Loyal client", basisPoints: 1000, amount: null }];
const editor = (properties: Partial<QuotationEditorProperties> & ReturnType<typeof actions>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <QuotationEditor
      locale="en"
      currency="EUR"
      items={Promise.resolve(ITEMS)}
      totals={Promise.resolve(TOTALS)}
      discounts={Promise.resolve(DISCOUNTS)}
      itemTypes={[{ identifier: "curtain", name: "Curtain" }]}
      {...properties}
    />
  </ToastProvider>
);
const line = (name: string) => within(screen.getByRole("heading", { name }).closest("article")!);

test("while on its way, its cards with skeletons", () => {
  const waiting = new Promise<never>(() => {});
  render(editor({ ...actions(), items: waiting, totals: waiting, discounts: waiting }));
  expect(screen.getByRole("heading", { name: "Lines" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Discounts" })).toBeTruthy();
  // Under each heading, what it holds, in plain words.
  const under = (name: string) => screen.getByRole("heading", { name }).nextElementSibling!.textContent;
  expect(under("Lines")).toBe("Each thing the client pays for: what it is, how many, its price and its VAT.");
  expect(under("Discounts")).toBe("Money taken off the whole quotation, as an amount or a percentage.");
  expect(under("Totals")).toBe("What the client pays in the end: before VAT, the VAT, and the total.");
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBe(3);
});

test("shows each line with its quantity, price and VAT, the job's discounts and the totals", async () => {
  await act(async () => render(editor({ ...actions(), totals: Promise.resolve(TOTALS) })));
  expect(line("Curtain fabric").getByText("2 m")).toBeTruthy();
  expect(line("Curtain fabric").getByText("€50.00")).toBeTruthy();
  expect(line("Curtain fabric").getByText("VAT 23%")).toBeTruthy();
  expect(line("Rail").getByText("No Price")).toBeTruthy();
  expect(screen.getByText("Loyal client")).toBeTruthy();
  expect(screen.getByText("10%")).toBeTruthy();
  expect(screen.getByText("Total").nextSibling!.textContent).toBe("€110.70");
});

test("Lines, Discounts and Totals are the quotation's sub-sections, each with its Add or Send in its heading's row", async () => {
  await act(async () => render(editor({ ...actions(), totals: Promise.resolve(TOTALS) })));
  const head = (name: string) => screen.getByRole("heading", { level: 3, name }).closest("header")!;
  expect(head("Lines").contains(screen.getByRole("button", { name: "Add Item" }))).toBe(true);
  expect(head("Discounts").contains(screen.getByRole("button", { name: "Add Discount" }))).toBe(true);
  expect(head("Totals").contains(screen.getByRole("button", { name: "Send" }))).toBe(true);
});

test("prices a line at once, and puts the old price back when refused", async () => {
  const given = actions();
  given.onPriceSet.mockResolvedValueOnce({ reason: "item-amount-invalid" } as never);
  await act(async () => render(editor(given)));
  const edit = async (value: string) => {
    await act(async () => fireEvent.click(line("Curtain fabric").getByRole("button", { name: "Edit Price" })));
    fireEvent.change(line("Curtain fabric").getByLabelText("Unit Price"), { target: { value } });
    await act(async () => fireEvent.click(line("Curtain fabric").getByRole("button", { name: "Save" })));
  };
  await edit("60");
  expect(given.onPriceSet).toHaveBeenCalledWith("fabric", euro(6_000));
  expect(line("Curtain fabric").getByText("€50.00")).toBeTruthy();
  // Refused: the form stays open as typed, the refusal on the field.
  const typed = line("Curtain fabric").getByLabelText("Unit Price") as HTMLInputElement;
  expect(typed.value).toBe("60");
  expect(typed.getAttribute("aria-invalid")).toBe("true");
  await act(async () => fireEvent.click(line("Curtain fabric").getByRole("button", { name: "Save" })));
  expect(line("Curtain fabric").getByText("€60.00")).toBeTruthy();
  expect(screen.getByText("Price saved.")).toBeTruthy();
  await act(async () => fireEvent.click(line("Curtain fabric").getByRole("button", { name: "Edit Price" })));
  fireEvent.change(line("Curtain fabric").getByLabelText("Unit Price"), { target: { value: "abc" } });
  await act(async () => fireEvent.click(line("Curtain fabric").getByRole("button", { name: "Save" })));
  expect(given.onPriceSet).toHaveBeenCalledTimes(2);
  await act(async () => fireEvent.click(line("Curtain fabric").getByRole("button", { name: "Cancel" })));
  expect(line("Curtain fabric").queryByLabelText("Unit Price")).toBeNull();
});

test("removes a line and a discount at once, and brings them back when refused", async () => {
  const given = actions();
  given.onItemRemove.mockResolvedValueOnce({ reason: "item-missing" } as never);
  await act(async () => render(editor(given)));
  await act(async () => fireEvent.click(line("Rail").getByRole("button", { name: "Remove" })));
  expect(given.onItemRemove).toHaveBeenCalledWith("rail");
  expect(screen.getByRole("heading", { name: "Rail" })).toBeTruthy();
  await act(async () => fireEvent.click(line("Rail").getByRole("button", { name: "Remove" })));
  expect(screen.queryByRole("heading", { name: "Rail" })).toBeNull();
  const discount = within(screen.getByText("Loyal client").closest("li")!);
  await act(async () => fireEvent.click(discount.getByRole("button", { name: "Remove" })));
  expect(given.onDiscountRemove).toHaveBeenCalledWith("loyal");
  expect(screen.queryByText("Loyal client")).toBeNull();
});

test("adds an item and a discount from their forms", async () => {
  const given = actions();
  await act(async () => render(editor(given)));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Item" })));
  const form = within(screen.getByRole("dialog", { name: "Add Item" }));
  fireEvent.change(form.getByLabelText("Description"), { target: { value: "Cushion" } });
  fireEvent.change(form.getByLabelText("Quantity"), { target: { value: "3" } });
  fireEvent.blur(form.getByLabelText("Quantity"));
  await act(async () => fireEvent.click(form.getByRole("button", { name: "Add" })));
  expect(given.onItemAdd).toHaveBeenCalledWith({ itemType: "curtain", description: "Cushion", quantity: 3 });
  expect(screen.getByText("Item added.")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Discount" })));
  const discount = within(screen.getByRole("dialog", { name: "Add Discount" }));
  fireEvent.change(discount.getByLabelText("Description"), { target: { value: "Opening" } });
  fireEvent.change(discount.getByLabelText("Percentage"), { target: { value: "12.5" } });
  fireEvent.blur(discount.getByLabelText("Percentage"));
  await act(async () => fireEvent.click(discount.getByRole("button", { name: "Add" })));
  expect(given.onDiscountAdd).toHaveBeenCalledWith({ description: "Opening", basisPoints: 1250 });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Discount" })));
  const fixed = within(screen.getByRole("dialog", { name: "Add Discount" }));
  fireEvent.click(fixed.getByRole("button", { name: "Fixed Amount" }));
  fireEvent.change(fixed.getByLabelText("Description"), { target: { value: "Round" } });
  fireEvent.change(fixed.getByLabelText("Amount"), { target: { value: "5" } });
  await act(async () => fireEvent.click(fixed.getByRole("button", { name: "Add" })));
  expect(given.onDiscountAdd).toHaveBeenLastCalledWith({ description: "Round", amount: 500 });
});

test("the Add Item form's fields take the dialog's full width", async () => {
  await act(async () => render(editor(actions())));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Item" })));
  const form = screen.getByRole("dialog", { name: "Add Item" }).querySelector("form")!;
  expect(form.className).toContain("form");
  const css = compileString(readFileSync(resolve("source/quotation-editor/index.module.scss"), "utf8"), {
    loadPaths: [resolve("source")],
    style: "expanded",
  }).css;
  const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, selector]) =>
    selector!.split(",").some((part) => part.trim() === ".form"),
  );
  const alignment = rules.flatMap(([, , body]) =>
    [...body!.matchAll(/align-items: ([^;]+);/g)].map((match) => match[1]),
  );
  expect(alignment.at(-1)).toBe("stretch");
});

test("an incomplete form isn't sent, and Cancel closes it", async () => {
  const given = actions();
  await act(async () => render(editor(given)));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Discount" })));
  const discount = within(screen.getByRole("dialog", { name: "Add Discount" }));
  fireEvent.change(discount.getByLabelText("Description"), { target: { value: "Nothing" } });
  await act(async () => fireEvent.click(discount.getByRole("button", { name: "Add" })));
  expect(given.onDiscountAdd).not.toHaveBeenCalled();
  fireEvent.click(discount.getByRole("button", { name: "Fixed Amount" }));
  fireEvent.change(discount.getByLabelText("Amount"), { target: { value: "abc" } });
  await act(async () => fireEvent.click(discount.getByRole("button", { name: "Add" })));
  expect(given.onDiscountAdd).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(discount.getByRole("button", { name: "Cancel" })));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Item" })));
  const form = within(screen.getByRole("dialog", { name: "Add Item" }));
  fireEvent.change(form.getByLabelText("Description"), { target: { value: "No quantity" } });
  await act(async () => fireEvent.click(form.getByRole("button", { name: "Add" })));
  expect(given.onItemAdd).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(form.getByRole("button", { name: "Cancel" })));
});

test("sends once every line has a price; unpriced, it says why", async () => {
  const given = actions();
  await act(async () => render(editor({ ...given, totals: Promise.resolve(null) })));
  expect(screen.getByText("Every item needs a price first.")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
  cleanup();
  await act(async () => render(editor(given)));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send" })));
  expect(given.onSend).toHaveBeenCalled();
  expect(screen.getByText("Quotation sent.")).toBeTruthy();
});

test("read-only, in Portuguese: no buttons, an empty job says so", async () => {
  await act(async () =>
    render(
      editor({
        ...actions(),
        locale: "pt",
        editable: false,
        itemTypes: [],
        items: Promise.resolve([]),
        discounts: Promise.resolve([{ id: "d", description: "Fixo", basisPoints: null, amount: euro(500) }]),
      }),
    ),
  );
  expect(screen.getByRole("heading", { name: "Ainda sem Artigos" })).toBeTruthy();
  expect(screen.getByText(/^5,00\s€$/u)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

test("a refused add keeps its form open; a refused discount removal comes back; an unpriced line is priced", async () => {
  const given = actions();
  given.onItemAdd.mockResolvedValueOnce({ reason: "item-type-unknown" } as never);
  given.onDiscountAdd.mockResolvedValueOnce({ reason: "discount-invalid" } as never);
  given.onDiscountRemove.mockResolvedValueOnce({ reason: "discount-missing" } as never);
  await act(async () => render(editor(given)));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Item" })));
  const form = within(screen.getByRole("dialog", { name: "Add Item" }));
  fireEvent.change(form.getByLabelText("Description"), { target: { value: "Cushion" } });
  fireEvent.change(form.getByLabelText("Quantity"), { target: { value: "1" } });
  fireEvent.blur(form.getByLabelText("Quantity"));
  await act(async () => fireEvent.click(form.getByRole("button", { name: "Add" })));
  expect(form.getByLabelText("Description")).toBeTruthy();
  await act(async () =>
    fireEvent(screen.getByRole("dialog", { name: "Add Item" }), new Event("cancel", { cancelable: true })),
  );
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Discount" })));
  const discount = within(screen.getByRole("dialog", { name: "Add Discount" }));
  fireEvent.change(discount.getByLabelText("Description"), { target: { value: "Opening" } });
  fireEvent.change(discount.getByLabelText("Percentage"), { target: { value: "5" } });
  fireEvent.blur(discount.getByLabelText("Percentage"));
  await act(async () => fireEvent.click(discount.getByRole("button", { name: "Add" })));
  expect(screen.getAllByText("That didn't work. Please try again.").length).toBe(2);
  await act(async () =>
    fireEvent(screen.getByRole("dialog", { name: "Add Discount" }), new Event("cancel", { cancelable: true })),
  );
  await act(async () =>
    fireEvent.click(within(screen.getByText("Loyal client").closest("li")!).getByRole("button", { name: "Remove" })),
  );
  expect(screen.getByText("Loyal client")).toBeTruthy();
  await act(async () => fireEvent.click(line("Rail").getByRole("button", { name: "Edit Price" })));
  fireEvent.change(line("Rail").getByLabelText("Unit Price"), { target: { value: "12.50" } });
  await act(async () => fireEvent.click(line("Rail").getByRole("button", { name: "Save" })));
  expect(given.onPriceSet).toHaveBeenCalledWith("rail", euro(1_250));
});
