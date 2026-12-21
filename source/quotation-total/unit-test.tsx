// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { QuotationTotal } from "@sharadox/work-web-library/quotation-total";

afterEach(cleanup);

const euro = (amount: number) => ({ amount, currency: "EUR" });

test("shows the subtotal, discounts, net, VAT per rate and total; no discount line without a discount", () => {
  const totals = {
    amount: euro(20_000),
    discount: euro(1_000),
    jobDiscount: euro(0),
    net: euro(19_000),
    tax: euro(3_910),
    total: euro(22_910),
    taxes: [
      { basisPoints: 2300, net: euro(17_000), tax: euro(3_910) },
      { basisPoints: 0, net: euro(2_000), tax: euro(0) },
    ],
  };
  render(<QuotationTotal locale="en" totals={totals} />);
  expect(screen.getByText("Subtotal").nextSibling!.textContent).toBe("€200.00");
  expect(screen.getByText("Discount").nextSibling!.textContent).toBe("−€10.00");
  expect(screen.getByText("Net").nextSibling!.textContent).toBe("€190.00");
  expect(screen.getByText("VAT 23% on €170.00").nextSibling!.textContent).toBe("€39.10");
  expect(screen.getByText("VAT 0% on €20.00").nextSibling!.textContent).toBe("€0.00");
  expect(screen.getByText("Total").nextSibling!.textContent).toBe("€229.10");
  cleanup();
  render(<QuotationTotal locale="pt" totals={{ ...totals, discount: euro(0), jobDiscount: euro(0), taxes: [] }} />);
  expect(screen.queryByText("Desconto")).toBeNull();
  expect(screen.getByText("Valor sem IVA")).toBeTruthy();
});
