"use client";
import * as React from "react";
import { FileText } from "lucide-react";
import { useDB } from "@/stores/db";
import { billPaid } from "@/lib/calculations/finance";
import { ledgerDoc } from "@/lib/documents/builders";
import { fmtDate, money, moneyPlain, todayISO } from "@/lib/formatting";
import { PageHeader } from "@/components/layout/page-header";
import { DataTable } from "@/components/tables/data-table";
import { TabPanel, TabsRoot } from "@/components/ui/overlays";
import { Button, Card, Field, Input, Select, Stat } from "@/components/ui/primitives";
import { usePreview } from "@/components/documents/doc-preview";
import type { DB } from "@/types";
import { cn } from "@/lib/utils";

interface Entry { date: string; ref: string; particulars: string; debit: number; credit: number }
interface Row extends Entry { balance: number }
const running = (entries: Entry[], sign: 1 | -1 = 1): Row[] => {
  let bal = 0;
  return [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.ref.localeCompare(b.ref)).map((e) => { bal += sign * (e.debit - e.credit); return { ...e, balance: bal }; });
};

function clientLedger(db: DB, id: string): Entry[] {
  const out: Entry[] = [];
  for (const i of db.invoices.filter((x) => x.clientId === id && x.status === "Issued")) {
    if (i.type === "Proforma") continue; // payment requests are not receivables
    if (i.type === "Credit Note") out.push({ date: i.issueDate, ref: i.ref, particulars: `Credit note`, debit: 0, credit: i.total });
    else out.push({ date: i.issueDate, ref: i.ref, particulars: `${i.type} – ${i.kind}`, debit: i.total, credit: 0 });
  }
  for (const p of db.payments.filter((x) => x.partyId === id)) {
    if (p.category === "client") out.push({ date: p.date, ref: p.ref, particulars: `Receipt (${p.method})${p.invoiceId ? ` against ${db.invoices.find((x) => x.id === p.invoiceId)?.ref}` : " on account"}`, debit: 0, credit: p.amount });
    if (p.category === "refund") out.push({ date: p.date, ref: p.ref, particulars: `Refund (${p.method})`, debit: p.amount, credit: 0 });
  }
  return out;
}
function vendorLedger(db: DB, id: string): Entry[] {
  const out: Entry[] = [];
  for (const b of db.bills.filter((x) => x.vendorId === id && x.status === "Approved")) out.push({ date: b.date, ref: b.ref, particulars: `Bill ${b.vendorBillNo} · ${db.events.find((e) => e.id === b.eventId)?.ref}`, debit: 0, credit: b.amount });
  for (const p of db.payments.filter((x) => x.partyId === id && x.category === "vendor")) out.push({ date: p.date, ref: p.ref, particulars: p.billId ? `Payment against ${db.bills.find((b) => b.id === p.billId)?.vendorBillNo}` : "Advance paid", debit: p.amount, credit: 0 });
  return out;
}
function itemLedger(db: DB, id: string): Entry[] {
  const signs: Record<string, number> = { Purchase: 1, Return: 1, Dispatch: -1, Damaged: 0, Missing: -1, Adjustment: -1, Reserve: 0, Release: 0 };
  return db.movements.filter((m) => m.itemId === id && signs[m.type] !== 0).map((m) => ({ date: m.at.slice(0, 10), ref: m.type, particulars: `${m.note}${m.eventId ? ` · ${db.events.find((e) => e.id === m.eventId)?.ref}` : ""}`, debit: signs[m.type] > 0 ? m.qty : 0, credit: signs[m.type] < 0 ? m.qty : 0 }));
}
function eventLedger(db: DB, id: string): Entry[] {
  const out: Entry[] = [];
  for (const p of db.payments.filter((x) => x.eventId === id)) out.push({ date: p.date, ref: p.ref, particulars: p.category === "client" ? "Client receipt" : p.category === "refund" ? "Refund to client" : `Paid ${db.vendors.find((v) => v.id === p.partyId)?.name}`, debit: p.direction === "in" ? p.amount : 0, credit: p.direction === "out" ? p.amount : 0 });
  for (const x of db.expenses.filter((e) => e.eventId === id && e.status === "Paid")) out.push({ date: x.date, ref: x.ref, particulars: `Expense · ${x.category} (${x.payee})`, debit: 0, credit: x.amount });
  return out;
}
function cashBook(db: DB, method: string): Entry[] {
  const out: Entry[] = [];
  for (const p of db.payments.filter((x) => !method || x.method === method)) out.push({ date: p.date, ref: p.ref, particulars: `${p.category === "client" ? "From" : "To"} ${p.category === "vendor" ? db.vendors.find((v) => v.id === p.partyId)?.name : db.clients.find((c) => c.id === p.partyId)?.name} · ${p.method}`, debit: p.direction === "in" ? p.amount : 0, credit: p.direction === "out" ? p.amount : 0 });
  for (const x of db.expenses.filter((e) => e.status === "Paid" && (!method || e.method === method))) out.push({ date: x.date, ref: x.ref, particulars: `Expense · ${x.category} · ${x.method}`, debit: 0, credit: x.amount });
  return out;
}

export default function LedgersPage() {
  const db = useDB() as unknown as DB;
  const preview = usePreview();
  const [tab, setTab] = React.useState("client");
  const [clientId, setClientId] = React.useState(db.clients[0]?.id ?? "");
  const [vendorId, setVendorId] = React.useState(db.vendors[0]?.id ?? "");
  const [itemId, setItemId] = React.useState(db.inventory[0]?.id ?? "");
  const [eventId, setEventId] = React.useState(db.events[0]?.id ?? "");
  const [method, setMethod] = React.useState("");
  const [from, setFrom] = React.useState(`${new Date().getFullYear() - 1}-04-01`);
  const [to, setTo] = React.useState(todayISO());

  const conf = {
    client: { entries: clientLedger(db, clientId), sign: 1 as const, unit: "money", dr: "Invoiced (Dr)", cr: "Received (Cr)", bal: "Receivable", party: db.clients.find((c) => c.id === clientId) },
    vendor: { entries: vendorLedger(db, vendorId), sign: -1 as const, unit: "money", dr: "Paid (Dr)", cr: "Billed (Cr)", bal: "Payable", party: db.vendors.find((v) => v.id === vendorId) },
    item: { entries: itemLedger(db, itemId), sign: 1 as const, unit: "qty", dr: "In", cr: "Out", bal: "Net movement", party: db.inventory.find((i) => i.id === itemId) },
    event: { entries: eventLedger(db, eventId), sign: 1 as const, unit: "money", dr: "Cash in", cr: "Cash out", bal: "Net cash", party: db.events.find((e) => e.id === eventId) },
    cash: { entries: cashBook(db, method), sign: 1 as const, unit: "money", dr: "Receipts", cr: "Payments", bal: "Net", party: { name: method || "All methods" } },
  }[tab as "client" | "vendor" | "item" | "event" | "cash"];

  const all = running(conf.entries, conf.sign);
  const opening = all.filter((r) => r.date < from).at(-1)?.balance ?? 0;
  const rows = all.filter((r) => r.date >= from && r.date <= to);
  const closing = rows.at(-1)?.balance ?? opening;
  const fmt = (n: number) => (conf.unit === "money" ? money(n) : n.toLocaleString("en-IN"));
  const totDr = rows.reduce((s, r) => s + r.debit, 0), totCr = rows.reduce((s, r) => s + r.credit, 0);
  const extra = tab === "vendor" ? db.bills.filter((b) => b.vendorId === vendorId && b.status === "Approved").reduce((s, b) => s + Math.max(0, b.amount - billPaid(db, b.id)), 0) : null;

  const pdf = () => {
    const name = (conf.party as { name?: string; title?: string } | undefined)?.name ?? (conf.party as { title?: string } | undefined)?.title ?? "";
    const f = (n: number) => (conf.unit === "money" ? moneyPlain(n) : String(n));
    preview.show(ledgerDoc(db, `${tab[0].toUpperCase() + tab.slice(1)} ledger – ${name}`, { label: "Account", lines: [name] }, `${fmtDate(from)} to ${fmtDate(to)}`,
      ["Date", "Ref", "Particulars", conf.dr, conf.cr, conf.bal],
      [["", "", "Opening balance", "", "", f(opening)], ...rows.map((r) => [fmtDate(r.date), r.ref, r.particulars, r.debit ? f(r.debit) : "", r.credit ? f(r.credit) : "", f(r.balance)])],
      [[conf.dr, f(totDr)], [conf.cr, f(totCr)], [`Closing ${conf.bal.toLowerCase()}`, f(closing), true]]));
  };

  const selector = {
    client: <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>{db.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>,
    vendor: <Select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>{db.vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select>,
    item: <Select value={itemId} onChange={(e) => setItemId(e.target.value)}>{db.inventory.map((i) => <option key={i.id} value={i.id}>{i.name}{i.rental ? " (rental)" : ""}</option>)}</Select>,
    event: <Select value={eventId} onChange={(e) => setEventId(e.target.value)}>{db.events.map((e) => <option key={e.id} value={e.id}>{e.ref} · {e.title}</option>)}</Select>,
    cash: <Select value={method} onChange={(e) => setMethod(e.target.value)}><option value="">All methods (cash + bank + UPI…)</option>{db.settings.paymentMethods.map((m) => <option key={m}>{m}</option>)}</Select>,
  }[tab as "client"];

  return (
    <>
      <PageHeader title="Ledgers" description="Running-balance statements. Opening balance is carried from entries before the period." actions={<Button variant="outline" onClick={pdf}><FileText className="h-4 w-4" />Statement PDF</Button>} />
      <TabsRoot value={tab} onValueChange={setTab} tabs={[{ value: "client", label: "Client ledger" }, { value: "vendor", label: "Vendor ledger" }, { value: "item", label: "Rental / stock ledger" }, { value: "event", label: "Event ledger" }, { value: "cash", label: "Cash & bank book" }]}>
        {["client", "vendor", "item", "event", "cash"].map((t) => <TabPanel key={t} value={t}><span className="sr-only">{t}</span></TabPanel>)}
      </TabsRoot>
      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-[2fr_1fr_1fr]">
        <Field label="Account">{selector}</Field>
        <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Opening" value={fmt(opening)} /><Stat label={conf.dr} value={fmt(totDr)} /><Stat label={conf.cr} value={fmt(totCr)} />
        <Stat label={`Closing ${conf.bal.toLowerCase()}`} value={fmt(closing)} tone={tab === "client" && closing > 0 ? "warning" : tab === "vendor" && closing > 0 ? "warning" : undefined} sub={extra !== null ? `Bills outstanding ${money(extra)}` : undefined} />
      </div>
      <DataTable key={tab} data={rows} pageSize={25} csvName={`${tab}-ledger`} searchText={(r) => `${r.ref} ${r.particulars}`} empty={{ title: "No entries in this period" }}
        columns={[
          { accessorKey: "date", header: "Date", cell: ({ row }) => fmtDate(row.original.date) }, { accessorKey: "ref", header: "Ref", cell: ({ row }) => <span className="font-mono text-xs">{row.original.ref}</span> },
          { accessorKey: "particulars", header: "Particulars" },
          { accessorKey: "debit", header: conf.dr, cell: ({ row }) => <span className="tabular-nums">{row.original.debit ? fmt(row.original.debit) : ""}</span> },
          { accessorKey: "credit", header: conf.cr, cell: ({ row }) => <span className="tabular-nums">{row.original.credit ? fmt(row.original.credit) : ""}</span> },
          { accessorKey: "balance", header: conf.bal, cell: ({ row }) => <span className={cn("font-medium tabular-nums", row.original.balance < 0 && "text-danger")}>{fmt(row.original.balance)}</span> },
        ]} />
      {preview.node}
    </>
  );
}
