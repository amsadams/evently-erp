"use client";
import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { format, parseISO, startOfMonth } from "date-fns";
import { useDB } from "@/stores/db";
import { assignmentTotal, eventFinancials, invoiceStatus, quoteTotal } from "@/lib/calculations/finance";
import { workedHours } from "@/services/attendance";
import { fmtDate, money, todayISO } from "@/lib/formatting";
import { PageHeader } from "@/components/layout/page-header";
import { DataTable } from "@/components/tables/data-table";
import { Card, Field, Input, Select, Stat } from "@/components/ui/primitives";
import type { DB } from "@/types";

type Col = { key: string; label: string; money?: boolean };
interface Register { id: string; label: string; group: string; cols: Col[]; rows: (db: DB) => Record<string, string | number>[] }
const d = (iso?: string) => (iso ? iso.slice(0, 10) : "");
const user = (db: DB, id?: string) => db.users.find((u) => u.id === id)?.name ?? "";
const client = (db: DB, id?: string) => db.clients.find((c) => c.id === id)?.name ?? "";
const vendor = (db: DB, id?: string) => db.vendors.find((v) => v.id === id)?.name ?? "";
const evRef = (db: DB, id?: string) => db.events.find((e) => e.id === id)?.ref ?? "";

const REGISTERS: Register[] = [
  { id: "leads", group: "Sales", label: "Enquiry register", cols: [{ key: "date", label: "Date" }, { key: "lead", label: "Lead" }, { key: "source", label: "Source" }, { key: "temp", label: "Temperature" }, { key: "stage", label: "Stage" }, { key: "owner", label: "Owner" }, { key: "budget", label: "Budget", money: true }],
    rows: (db) => db.leads.map((l) => ({ date: d(l.createdAt), lead: l.name, source: l.source, temp: l.temperature ?? "Warm", stage: l.stage, owner: user(db, l.ownerId), budget: l.budget })) },
  { id: "events", group: "Sales", label: "Booking register", cols: [{ key: "date", label: "Created" }, { key: "ref", label: "Ref" }, { key: "event", label: "Event" }, { key: "client", label: "Client" }, { key: "eventDate", label: "Event date" }, { key: "status", label: "Status" }, { key: "value", label: "Value", money: true }],
    rows: (db) => db.events.map((e) => ({ date: d(e.createdAt), ref: e.ref, event: e.title, client: client(db, e.clientId), eventDate: e.startDate, status: e.status, value: eventFinancials(db, e).estimatedRevenue })) },
  { id: "quotes", group: "Sales", label: "Quotation register", cols: [{ key: "date", label: "Date" }, { key: "ref", label: "Ref" }, { key: "client", label: "Client" }, { key: "event", label: "Event" }, { key: "version", label: "Ver." }, { key: "status", label: "Status" }, { key: "total", label: "Total", money: true }],
    rows: (db) => db.quotations.map((q) => ({ date: d(q.createdAt), ref: q.ref, client: client(db, q.clientId), event: evRef(db, q.eventId), version: q.version, status: q.status, total: quoteTotal(q) })) },
  { id: "so", group: "Sales", label: "Sales order register", cols: [{ key: "date", label: "Date" }, { key: "ref", label: "Ref" }, { key: "client", label: "Client" }, { key: "event", label: "Event" }, { key: "tax", label: "Tax", money: true }, { key: "total", label: "Total", money: true }],
    rows: (db) => db.salesOrders.map((s) => ({ date: d(s.createdAt), ref: s.ref, client: client(db, s.clientId), event: evRef(db, s.eventId), tax: s.taxTotal, total: s.total })) },
  { id: "sales", group: "Accounts", label: "Sales register (invoices)", cols: [{ key: "date", label: "Date" }, { key: "ref", label: "Ref" }, { key: "type", label: "Type" }, { key: "client", label: "Client" }, { key: "status", label: "Status" }, { key: "taxable", label: "Taxable", money: true }, { key: "tax", label: "Tax", money: true }, { key: "total", label: "Total", money: true }],
    rows: (db) => db.invoices.filter((i) => i.status !== "Draft").map((i) => { const sign = i.type === "Credit Note" ? -1 : 1; return { date: i.issueDate, ref: i.ref, type: i.type, client: client(db, i.clientId), status: invoiceStatus(db, i), taxable: sign * i.subtotal, tax: sign * i.tax, total: sign * i.total }; }) },
  { id: "receipts", group: "Accounts", label: "Receipt register", cols: [{ key: "date", label: "Date" }, { key: "ref", label: "Ref" }, { key: "client", label: "From" }, { key: "invoice", label: "Against" }, { key: "method", label: "Method" }, { key: "reference", label: "Reference" }, { key: "amount", label: "Amount", money: true }],
    rows: (db) => db.payments.filter((p) => p.category === "client").map((p) => ({ date: p.date, ref: p.ref, client: client(db, p.partyId), invoice: db.invoices.find((i) => i.id === p.invoiceId)?.ref ?? "On account", method: p.method, reference: p.reference, amount: p.amount })) },
  { id: "po", group: "Purchases", label: "Purchase / work order register", cols: [{ key: "date", label: "Ordered" }, { key: "ref", label: "PO" }, { key: "vendor", label: "Vendor" }, { key: "event", label: "Event" }, { key: "status", label: "Status" }, { key: "value", label: "Value", money: true }],
    rows: (db) => db.assignments.filter((a) => a.poRef).map((a) => ({ date: d(a.orderedAt), ref: a.poRef!, vendor: vendor(db, a.vendorId), event: evRef(db, a.eventId), status: a.status, value: assignmentTotal(a) })) },
  { id: "bills", group: "Purchases", label: "Purchase register (vendor bills)", cols: [{ key: "date", label: "Bill date" }, { key: "ref", label: "Ref" }, { key: "bill", label: "Vendor bill no." }, { key: "vendor", label: "Vendor" }, { key: "event", label: "Event" }, { key: "status", label: "Status" }, { key: "amount", label: "Amount", money: true }],
    rows: (db) => db.bills.map((b) => ({ date: b.date, ref: b.ref, bill: b.vendorBillNo, vendor: vendor(db, b.vendorId), event: evRef(db, b.eventId), status: b.status, amount: b.amount })) },
  { id: "vpay", group: "Purchases", label: "Vendor payment register", cols: [{ key: "date", label: "Date" }, { key: "ref", label: "Ref" }, { key: "vendor", label: "Paid to" }, { key: "against", label: "Against" }, { key: "method", label: "Method" }, { key: "amount", label: "Amount", money: true }],
    rows: (db) => db.payments.filter((p) => p.category !== "client").map((p) => ({ date: p.date, ref: p.ref, vendor: p.category === "refund" ? `${client(db, p.partyId)} (refund)` : vendor(db, p.partyId), against: p.billId ? db.bills.find((b) => b.id === p.billId)?.vendorBillNo ?? "" : p.category === "refund" ? "Refund" : "Advance", method: p.method, amount: p.amount })) },
  { id: "expenses", group: "Accounts", label: "Expense & petty cash register", cols: [{ key: "date", label: "Date" }, { key: "ref", label: "Ref" }, { key: "category", label: "Category" }, { key: "payee", label: "Payee" }, { key: "event", label: "Event" }, { key: "petty", label: "Petty cash" }, { key: "status", label: "Status" }, { key: "amount", label: "Amount", money: true }],
    rows: (db) => db.expenses.map((x) => ({ date: x.date, ref: x.ref, category: x.category, payee: x.payee, event: evRef(db, x.eventId) || "Company", petty: x.pettyCash ? "Yes" : "No", status: x.status, amount: x.amount })) },
  { id: "stock", group: "Inventory", label: "Stock movement register", cols: [{ key: "date", label: "Date" }, { key: "item", label: "Item" }, { key: "type", label: "Movement" }, { key: "qty", label: "Qty" }, { key: "event", label: "Event" }, { key: "by", label: "By" }, { key: "note", label: "Note" }],
    rows: (db) => db.movements.map((m) => ({ date: d(m.at), item: db.inventory.find((i) => i.id === m.itemId)?.name ?? "", type: m.type, qty: m.qty, event: evRef(db, m.eventId), by: user(db, m.byUserId), note: m.note })) },
  { id: "rentals", group: "Inventory", label: "Rental register", cols: [{ key: "date", label: "From" }, { key: "to", label: "To" }, { key: "item", label: "Rental item" }, { key: "event", label: "Event" }, { key: "reserved", label: "Reserved" }, { key: "out", label: "Dispatched" }, { key: "back", label: "Returned" }, { key: "value", label: "Rental value", money: true }],
    rows: (db) => db.allocations.filter((a) => db.inventory.find((i) => i.id === a.itemId)?.rental).map((a) => { const it = db.inventory.find((i) => i.id === a.itemId)!; const days = Math.max(1, (parseISO(a.to).getTime() - parseISO(a.from).getTime()) / 86400000 + 1); return { date: a.from, to: a.to, item: it.name, event: evRef(db, a.eventId), reserved: a.reserved, out: a.dispatched, back: a.returned, value: Math.round(it.rentalRate * a.reserved * days) }; }) },
  { id: "attendance", group: "Team", label: "Attendance register", cols: [{ key: "date", label: "Date" }, { key: "staff", label: "Staff" }, { key: "in", label: "In" }, { key: "out", label: "Out" }, { key: "hours", label: "Hours" }, { key: "site", label: "Location" }, { key: "status", label: "Status" }],
    rows: (db) => db.attendance.map((a) => ({ date: a.date, staff: user(db, a.userId), in: a.checkIn ? format(parseISO(a.checkIn.at), "HH:mm") : "", out: a.checkOut ? format(parseISO(a.checkOut.at), "HH:mm") : "", hours: +workedHours(a).toFixed(1), site: a.checkIn?.siteName ?? "", status: a.status })) },
  { id: "incentives", group: "Team", label: "Incentive register", cols: [{ key: "date", label: "Date" }, { key: "ref", label: "Ref" }, { key: "staff", label: "Staff" }, { key: "event", label: "Booking" }, { key: "status", label: "Status" }, { key: "booking", label: "Booking value", money: true }, { key: "amount", label: "Incentive", money: true }],
    rows: (db) => db.incentives.map((i) => ({ date: d(i.createdAt), ref: i.ref, staff: user(db, i.userId), event: evRef(db, i.eventId), status: i.status, booking: i.bookingValue, amount: i.amount })) },
  { id: "meetings", group: "Team", label: "Meeting register", cols: [{ key: "date", label: "Date" }, { key: "time", label: "Time" }, { key: "title", label: "Meeting" }, { key: "with", label: "With" }, { key: "mode", label: "Mode" }, { key: "staff", label: "Staff" }, { key: "status", label: "Status" }],
    rows: (db) => db.meetings.map((m) => ({ date: m.date, time: `${m.start}–${m.end}`, title: m.title, with: client(db, m.clientId) || db.leads.find((l) => l.id === m.leadId)?.name || "Internal", mode: m.mode, staff: m.attendeeIds.map((a) => user(db, a)).join(", "), status: m.status })) },
  { id: "feedback", group: "Sales", label: "Client feedback register", cols: [{ key: "date", label: "Date" }, { key: "event", label: "Event" }, { key: "client", label: "Client" }, { key: "overall", label: "Rating" }, { key: "nps", label: "NPS" }, { key: "status", label: "Status" }],
    rows: (db) => db.feedback.map((f) => { const e = db.events.find((x) => x.id === f.eventId); return { date: d(f.response?.at ?? f.createdAt), event: e?.ref ?? "", client: client(db, e?.clientId), overall: f.response?.overall ?? "", nps: f.response?.nps ?? "", status: f.response ? "Received" : new Date(f.expiresAt) < new Date() ? "Expired" : "Awaiting" }; }) },
  { id: "documents", group: "Accounts", label: "Document register", cols: [{ key: "date", label: "Generated" }, { key: "ref", label: "Number" }, { key: "kind", label: "Type" }, { key: "version", label: "Ver." }, { key: "party", label: "Party" }, { key: "status", label: "Status" }],
    rows: (db) => db.documents.map((x) => ({ date: d(x.createdAt), ref: x.ref, kind: x.kind, version: x.version, party: x.partyName, status: x.superseded ? "Superseded" : x.status })) },
];

export default function RegistersPage() {
  const db = useDB() as unknown as DB;
  const [rid, setRid] = React.useState("sales");
  const [from, setFrom] = React.useState(format(startOfMonth(new Date(new Date().getFullYear(), 0, 1)), "yyyy-MM-dd"));
  const [to, setTo] = React.useState(format(new Date(new Date().getFullYear(), 11, 31), "yyyy-MM-dd"));
  const reg = REGISTERS.find((r) => r.id === rid)!;
  const rows = React.useMemo(() => reg.rows(db).filter((r) => { const x = String(r.date ?? ""); return !x || (x >= from && x <= to); }).sort((a, b) => String(b.date).localeCompare(String(a.date))), [db, reg, from, to]);
  const moneyCols = reg.cols.filter((c) => c.money);
  const columns: ColumnDef<Record<string, string | number>, unknown>[] = reg.cols.map((c) => ({
    accessorKey: c.key, header: c.label,
    cell: ({ row }) => { const v = row.original[c.key]; return c.money ? <span className={typeof v === "number" && v < 0 ? "tabular-nums text-danger" : "tabular-nums"}>{money(Number(v) || 0)}</span> : c.key === "date" || c.key === "to" ? fmtDate(String(v)) : String(v ?? ""); },
  }));
  const groups = [...new Set(REGISTERS.map((r) => r.group))];
  return (
    <>
      <PageHeader title="Registers" description="Chronological books of every transaction type, filtered by period, with totals and CSV export." />
      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-[2fr_1fr_1fr]">
        <Field label="Register"><Select value={rid} onChange={(e) => setRid(e.target.value)}>{groups.map((g) => <optgroup key={g} label={g}>{REGISTERS.filter((r) => r.group === g).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</optgroup>)}</Select></Field>
        <Field label="From"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value || todayISO())} /></Field>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Entries" value={rows.length} />
        {moneyCols.slice(-3).map((c) => <Stat key={c.key} label={`Total ${c.label.toLowerCase()}`} value={money(rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0))} />)}
      </div>
      <DataTable key={rid} data={rows} columns={columns} csvName={`${reg.id}-register-${from}-to-${to}`} pageSize={20} searchText={(r) => Object.values(r).join(" ")} empty={{ title: "No entries in this period" }} />
    </>
  );
}
