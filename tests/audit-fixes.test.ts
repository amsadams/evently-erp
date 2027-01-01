import { beforeEach, describe, expect, it } from "vitest";
import { REPORTS } from "@/lib/calculations/analytics";
import { eventAdvance, eventFinancials, invoiceBalance, invoiceCreditLeft, invoiceStatus } from "@/lib/calculations/finance";
import { invoiceDoc } from "@/lib/documents/builders";
import { staffChangeBlocked } from "@/lib/permissions";
import { buildSeed } from "@/mock-data/seed";
import { createStaff, resetPassword, setUserActive, unlockAccount, updateStaff } from "@/services/auth";
import { applyAdvance, createInvoice, issueCreditNote, recordClientPayment, recordRefund, voidInvoice, type NewInvoiceInput } from "@/services/sales";
import { useDB } from "@/stores/db";
import type { DB, InvoiceType } from "@/types";

const as = (id: string) => useDB.setState({ currentUserId: id });
const db = () => useDB.getState() as unknown as DB;
const roleOf = (id: string) => db().users.find((u) => u.id === id)!.roleId;
beforeEach(() => { useDB.setState(buildSeed() as never); as("u1"); });

describe("staff role escalation (F15)", () => {
  const person = { name: "New Person", email: "new@evently.demo", phone: "", departmentId: "dp1" };

  it("stops a manager making themselves or anyone else an administrator", async () => {
    as("u2");
    expect(updateStaff("u2", { roleId: "r_admin" }).ok).toBe(false);
    expect(updateStaff("u3", { roleId: "r_admin" }).ok).toBe(false);
    expect((await createStaff({ ...person, roleId: "r_admin" })).ok).toBe(false);
    expect([roleOf("u2"), roleOf("u3")]).toEqual(["r_manager", "r_coord"]);
    expect(db().users.some((u) => u.email === person.email)).toBe(false);
  });
  it("stops a manager taking over or disabling an administrator's account", async () => {
    as("u2");
    const before = JSON.stringify(db().credentials.find((c) => c.userId === "u1"));
    expect((await resetPassword("u1")).ok).toBe(false);
    expect(updateStaff("u1", { email: "mine@evently.demo" }).ok).toBe(false);
    expect(setUserActive("u1", false).ok).toBe(false);
    expect(unlockAccount("u1")).toMatchObject({ ok: false });
    expect(JSON.stringify(db().credentials.find((c) => c.userId === "u1"))).toBe(before);
    expect(db().users.find((u) => u.id === "u1")).toMatchObject({ email: "aarav@evently.demo", active: true });
  });
  it("lets nobody change their own role, but allows their other details", () => {
    expect(updateStaff("u1", { roleId: "r_manager" }).ok).toBe(false);
    expect(updateStaff("u1", { roleId: "r_admin", phone: "+91 90000 00000" }).ok).toBe(true);
    expect(roleOf("u1")).toBe("r_admin");
  });
  it("still lets managers run everyday staff accounts and administrators run all of them", async () => {
    as("u2");
    expect(updateStaff("u3", { roleId: "r_finance" }).ok).toBe(true);
    expect((await createStaff({ ...person, roleId: "r_coord" })).ok).toBe(true);
    expect((await resetPassword("u3")).ok).toBe(true);
    expect(unlockAccount("u3")).toMatchObject({ ok: true });
    as("u1");
    expect(updateStaff("u2", { roleId: "r_admin" }).ok).toBe(true);
    expect(setUserActive("u2", false).ok).toBe(true);
  });
  it("keeps administrators in charge even if their own role loses a permission managers have", () => {
    const d = db(); const admin = d.roles.find((r) => r.id === "r_admin")!;
    const roles = d.roles.map((r) => (r === admin ? { ...r, permissions: r.permissions.filter((p) => p !== "finance.write") } : r));
    expect(staffChangeBlocked({ ...d, roles, currentUserId: "u1" }, "u2")).toBeNull();
  });
  it("refuses unknown people and roles", async () => {
    expect((await resetPassword("nobody")).ok).toBe(false);
    expect(updateStaff("u3", { roleId: "r_ghost" }).ok).toBe(false);
  });
});

/** e7 has no sales order, invoices or payments in the seed. */
const E = "e7";
const clientId = () => db().events.find((e) => e.id === E)!.clientId;
const bill = (type: InvoiceType, amount: number, over: Partial<NewInvoiceInput> = {}) => {
  const r = createInvoice({ eventId: E, clientId: clientId(), type, kind: "Final", lines: [{ id: "l1", description: "Event", amount, taxRate: 18 }], taxMode: "exclusive", dueDate: "2099-01-01", note: "", issue: true, ...over });
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const inv = (id: string) => db().invoices.find((i) => i.id === id)!;
const pay = (invoiceId: string | undefined, amount: number) => recordClientPayment({ invoiceId, eventId: E, clientId: clientId(), amount, method: "UPI", date: "2027-01-02", reference: "", note: "" });
const fin = () => eventFinancials(db(), db().events.find((e) => e.id === E)!);

describe("advances (F1)", () => {
  it("takes an advance off the final invoice, once", () => {
    const pf = bill("Proforma", 30000_00); // 35,400 with GST
    expect(pay(pf, 35400_00).ok).toBe(true);
    const ti = bill("Tax Invoice", 100000_00, { applyAdvance: true }); // 1,18,000 with GST
    expect(invoiceBalance(db(), inv(ti))).toBe(82600_00);
    expect(invoiceStatus(db(), inv(ti))).toBe("Partially Paid");
    expect(fin()).toMatchObject({ received: 35400_00, receivable: 82600_00, advanceUnapplied: 0 });
    expect(applyAdvance(ti).ok).toBe(false);
    const second = bill("Tax Invoice", 10000_00, { applyAdvance: true });
    expect(invoiceBalance(db(), inv(second))).toBe(11800_00);
    expect(pay(ti, 82600_01).ok).toBe(false);
    expect(pay(ti, 82600_00).ok).toBe(true);
    expect(invoiceStatus(db(), inv(ti))).toBe("Paid");
  });
  it("leaves an advance alone until someone applies it, and shows it separately", () => {
    pay(bill("Proforma", 10000_00), 11800_00);
    const ti = bill("Tax Invoice", 50000_00);
    expect(invoiceBalance(db(), inv(ti))).toBe(59000_00);
    expect(fin()).toMatchObject({ receivable: 59000_00, advanceUnapplied: 11800_00 });
    expect(applyAdvance(ti)).toMatchObject({ ok: true, data: 11800_00 });
    expect(invoiceBalance(db(), inv(ti))).toBe(47200_00);
  });
  it("splits a large advance across invoices and uses payments on account too", () => {
    pay(undefined, 20000_00); pay(undefined, 5000_00);
    const a = bill("Bill of Supply", 12000_00, { taxMode: "none", applyAdvance: true });
    const b = bill("Bill of Supply", 30000_00, { taxMode: "none", applyAdvance: true });
    expect([invoiceBalance(db(), inv(a)), invoiceBalance(db(), inv(b))]).toEqual([0, 17000_00]);
  });
  it("never applies money that was refunded", () => {
    pay(undefined, 20000_00);
    expect(recordRefund({ eventId: E, clientId: clientId(), amount: 15000_00, method: "UPI", reference: "", note: "Reduced scope" }).ok).toBe(true);
    expect(eventAdvance(db(), E)).toBe(5000_00);
    const a = bill("Bill of Supply", 30000_00, { taxMode: "none", applyAdvance: true });
    expect(invoiceBalance(db(), inv(a))).toBe(25000_00);
    expect(eventAdvance(db(), E)).toBe(0);
  });
  it("frees the advance again when the invoice is voided", () => {
    pay(undefined, 5000_00);
    const a = bill("Bill of Supply", 30000_00, { taxMode: "none", applyAdvance: true });
    expect(voidInvoice(a, "Wrong client").ok).toBe(true);
    expect(eventAdvance(db(), E)).toBe(5000_00);
  });
  it("refuses proformas, drafts and people without finance rights", () => {
    pay(undefined, 5000_00);
    const draft = bill("Tax Invoice", 1000_00, { issue: false, applyAdvance: true });
    expect(eventAdvance(db(), E)).toBe(5000_00);
    expect(applyAdvance(draft).ok).toBe(false);
    expect(applyAdvance(bill("Proforma", 1000_00)).ok).toBe(false);
    const ti = bill("Tax Invoice", 1000_00);
    as("u3");
    expect(applyAdvance(ti).ok).toBe(false);
  });
  it("prints the advance on the invoice", () => {
    pay(undefined, 5000_00);
    const a = bill("Bill of Supply", 30000_00, { taxMode: "none", applyAdvance: true });
    const totals = invoiceDoc(db(), inv(a)).totals.map((t) => t.slice(0, 2).join(" "));
    expect(totals).toContain("Advance adjusted Rs. 5,000.00");
    expect(totals).toContain("Balance due Rs. 25,000.00");
  });
});

describe("credit notes (F2, F3)", () => {
  const credit = (id: string, amount: number) => issueCreditNote(id, amount, "Reduced scope");
  const note = (r: ReturnType<typeof issueCreditNote>) => inv(r.ok ? r.data : "");

  it("reverses GST in proportion", () => {
    const n = note(credit(bill("Tax Invoice", 100000_00), 11800_00));
    expect(n).toMatchObject({ subtotal: 10000_00, tax: 1800_00, total: 11800_00 });
  });
  it("reverses exactly the tax charged when credited in uneven parts", () => {
    const id = bill("Tax Invoice", 333_33); const t = inv(id);
    const parts = [100_01, 100_02, t.total - 200_03].map((a) => note(credit(id, a)));
    expect(parts.reduce((s, n) => s + n.tax, 0)).toBe(t.tax);
    expect(parts.reduce((s, n) => s + n.subtotal, 0)).toBe(t.subtotal);
    expect(parts.every((n) => n.subtotal + n.tax === n.total)).toBe(true);
  });
  it("keeps each rate of a mixed invoice and adds no tax to a bill of supply", () => {
    const id = bill("Tax Invoice", 0, { lines: [{ id: "a", description: "Food", amount: 1000_00, taxRate: 5 }, { id: "b", description: "Decor", amount: 1000_00, taxRate: 18 }] });
    const n = note(credit(id, inv(id).total));
    expect(n.tax).toBe(230_00);
    expect(n.lines.map((l) => [l.taxRate, l.amount])).toEqual([[5, 1050_00], [18, 1180_00]]);
    expect(note(credit(bill("Bill of Supply", 500_00, { taxMode: "none" }), 200_00))).toMatchObject({ tax: 0, subtotal: 200_00, total: 200_00 });
  });
  it("caps all credit notes together at the invoice total", () => {
    const id = bill("Tax Invoice", 100000_00);
    expect(credit(id, 100000_00).ok).toBe(true);
    expect(invoiceCreditLeft(db(), inv(id))).toBe(18000_00);
    expect(credit(id, 18000_01).ok).toBe(false);
    const last = credit(id, 18000_00);
    expect(last.ok).toBe(true);
    expect(credit(id, 1).ok).toBe(false);
    expect(voidInvoice(note(last).id, "Mistake").ok).toBe(true);
    expect(invoiceCreditLeft(db(), inv(id))).toBe(18000_00);
  });
  it("lowers the balance without counting the credit twice", () => {
    const id = bill("Tax Invoice", 100000_00);
    credit(id, 18000_00);
    expect(invoiceBalance(db(), inv(id))).toBe(100000_00);
    expect(fin()).toMatchObject({ invoiced: 100000_00, receivable: 100000_00 });
    const owed = REPORTS.find((r) => r.id === "receivables")!.run(db(), { from: "2020-01-01", to: "2099-12-31", typeId: "", eventId: "" });
    expect(owed.rows.find((r) => r.ref === inv(id).ref)).toMatchObject({ balance: 100000_00 });
    expect(pay(id, 100000_01).ok).toBe(false);
    credit(id, 100000_00);
    expect(invoiceStatus(db(), inv(id))).toBe("Credited");
    expect(fin()).toMatchObject({ invoiced: 0, receivable: 0 });
  });
  it("won't void an invoice that still has credit notes", () => {
    const id = bill("Tax Invoice", 1000_00); credit(id, 100_00);
    expect(voidInvoice(id, "Mistake").ok).toBe(false);
  });
});
