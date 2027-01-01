import type { Invoice, InvoiceLine, Money, TaxMode } from "@/types";
import { allocate, applyTax } from "./money";

export function computeInvoiceTotals(lines: InvoiceLine[], mode: TaxMode): { subtotal: Money; tax: Money; total: Money } {
  let subtotal = 0, tax = 0, total = 0;
  for (const l of lines) {
    const t = applyTax(l.amount, l.taxRate, mode);
    subtotal += t.taxable; tax += t.tax; total += t.total;
  }
  return { subtotal, tax, total };
}

/**
 * The tax-inclusive lines and totals of a credit note for `amount`, at the invoice's own tax rates.
 * `earlier` are the credit notes already issued: the last one takes the remaining paise, so a fully
 * credited invoice reverses exactly the tax it charged.
 */
export function creditNoteParts(src: Invoice, amount: Money, earlier: Invoice[], text: string) {
  const weights = src.lines.map((l) => applyTax(l.amount, l.taxRate, src.taxMode).total);
  const shares = allocate(amount, weights);
  const lines: InvoiceLine[] = src.lines.map((l, i) => ({ id: `${l.id}_cn`, description: text, amount: shares[i], taxRate: src.taxMode === "none" ? 0 : l.taxRate })).filter((l) => l.amount > 0);
  const share = Math.round((src.tax * amount) / src.total);
  const taxLeft = src.tax - earlier.reduce((a, n) => a + n.tax, 0);
  const last = amount === src.total - earlier.reduce((a, n) => a + n.total, 0);
  // Only absorb rounding. Older notes saved without tax must not push it all onto this one.
  const tax = last && Math.abs(taxLeft - share) <= earlier.length ? taxLeft : share;
  const taxMode: TaxMode = src.taxMode === "none" ? "none" : "inclusive";
  return { lines, taxMode, totals: { subtotal: amount - tax, tax, total: amount } };
}
