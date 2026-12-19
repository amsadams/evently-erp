"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Trophy } from "lucide-react";
import { z } from "zod";
import { useDB } from "@/stores/db";
import { useCurrentUser } from "@/hooks/use-app";
import { addManualIncentive, saveIncentiveRule, setIncentiveStatus } from "@/services/crm2";
import { fmtDate, money } from "@/lib/formatting";
import { PageHeader } from "@/components/layout/page-header";
import { DataTable } from "@/components/tables/data-table";
import { ActionMenu, TabPanel, TabsRoot, toast } from "@/components/ui/overlays";
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Progress, Stat, StatusBadge } from "@/components/ui/primitives";
import { FormDialog } from "@/components/forms/form-dialog";
import type { DB, IncentiveEntry, IncentiveRule } from "@/types";

export default function IncentivesPage() {
  const db = useDB() as unknown as DB;
  const { user, can } = useCurrentUser();
  const manage = can("incentives.manage");
  const [tab, setTab] = React.useState("register");
  const [ruleDlg, setRuleDlg] = React.useState<{ rule?: IncentiveRule } | null>(null);
  const [manual, setManual] = React.useState(false);
  const rows = manage ? db.incentives : db.incentives.filter((i) => i.userId === user.id);
  const sum = (st: string[]) => rows.filter((i) => st.includes(i.status)).reduce((s, i) => s + i.amount, 0);
  const act = (i: IncentiveEntry, s: IncentiveEntry["status"]) => { const r = setIncentiveStatus(i.id, s); if (r.ok) toast.success(`Marked ${s.toLowerCase()}`, i.ref); else toast.error(r.error); };

  const cols: ColumnDef<IncentiveEntry, unknown>[] = [
    { accessorKey: "ref", header: "Ref", cell: ({ row }) => <span className="font-mono text-xs">{row.original.ref}</span> },
    { id: "staff", accessorFn: (i) => db.users.find((u) => u.id === i.userId)?.name ?? "", header: "Staff", cell: ({ row }) => <span className="flex items-center gap-2"><Avatar name={db.users.find((u) => u.id === row.original.userId)?.name ?? "?"} className="h-6 w-6 text-[10px]" />{db.users.find((u) => u.id === row.original.userId)?.name}</span> },
    { id: "event", accessorFn: (i) => db.events.find((e) => e.id === i.eventId)?.title ?? "", header: "Converted booking", cell: ({ row }) => { const e = db.events.find((x) => x.id === row.original.eventId); return <Link href={`/events/${row.original.eventId}`} className="hover:text-primary"><p className="font-medium">{e?.title}</p><p className="text-xs text-muted">{e?.ref}{row.original.leadId ? ` · lead ${db.leads.find((l) => l.id === row.original.leadId)?.name}` : ""}</p></Link>; } },
    { id: "rule", accessorFn: (i) => db.incentiveRules.find((r) => r.id === i.ruleId)?.name ?? "Manual", header: "Rule", cell: ({ row }) => <span className="text-xs text-muted">{db.incentiveRules.find((r) => r.id === row.original.ruleId)?.name ?? "Manual adjustment"}</span> },
    { accessorKey: "bookingValue", header: "Booking", cell: ({ row }) => <span className="tabular-nums">{money(row.original.bookingValue)}</span> },
    { accessorKey: "amount", header: "Incentive", cell: ({ row }) => <span className="font-semibold tabular-nums">{money(row.original.amount)}</span> },
    { accessorKey: "createdAt", header: "Earned", cell: ({ row }) => fmtDate(row.original.createdAt) },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    ...(manage ? [{ id: "act", header: "", enableSorting: false, cell: ({ row: { original: i } }: any) => (
      <div onClick={(e) => e.stopPropagation()}><ActionMenu trigger={<Button size="sm" variant="ghost">Actions</Button>} items={[
        { label: "Approve", disabled: i.status !== "Pending", onSelect: () => act(i, "Approved") },
        { label: "Mark paid", disabled: i.status !== "Approved", onSelect: () => act(i, "Paid") },
        { label: "Reject", danger: true, disabled: i.status === "Paid" || i.status === "Rejected", onSelect: () => act(i, "Rejected") },
      ]} /></div>) } as ColumnDef<IncentiveEntry, unknown>] : []),
  ];

  const board = db.users.filter((u) => u.active).map((u) => {
    const es = db.incentives.filter((i) => i.userId === u.id && i.status !== "Rejected");
    const owned = db.leads.filter((l) => l.ownerId === u.id);
    const won = owned.filter((l) => l.stage === "Won").length;
    return { u, earned: es.reduce((s, i) => s + i.amount, 0), paid: es.filter((i) => i.status === "Paid").reduce((s, i) => s + i.amount, 0), conversions: es.length, leads: owned.length, rate: owned.length ? Math.round((won / owned.length) * 100) : 0 };
  }).sort((a, b) => b.earned - a.earned);
  const top = Math.max(1, ...board.map((b) => b.earned));

  return (
    <>
      <PageHeader title="Incentives" description="Sales incentives are earned automatically when a lead you own converts into a confirmed booking, then approved and paid by finance (maker-checker)."
        actions={manage && <Button variant="outline" onClick={() => setManual(true)}><Plus className="h-4 w-4" />Manual entry</Button>} />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Pending approval" value={money(sum(["Pending"]))} tone="warning" basis="Accrued" />
        <Stat label="Approved, unpaid" value={money(sum(["Approved"]))} basis="Payable" />
        <Stat label="Paid" value={money(sum(["Paid"]))} tone="success" basis="Paid" />
        <Stat label="Conversions credited" value={rows.filter((i) => i.status !== "Rejected").length} />
      </div>
      <TabsRoot value={tab} onValueChange={setTab} tabs={[{ value: "register", label: "Incentive register", count: rows.length }, { value: "board", label: "Leaderboard" }, ...(manage ? [{ value: "rules", label: "Rules", count: db.incentiveRules.length }] : [])]}>
        <TabPanel value="register">
          <DataTable data={rows} columns={cols} csvName="incentive-register" pageSize={12} initialSort={[{ id: "createdAt", desc: true }]}
            searchText={(i) => `${i.ref} ${db.users.find((u) => u.id === i.userId)?.name} ${db.events.find((e) => e.id === i.eventId)?.title}`}
            filters={[{ key: "st", label: "Status", options: ["Pending", "Approved", "Paid", "Rejected"], get: (i) => i.status }, ...(manage ? [{ key: "u", label: "Staff", options: db.users.map((u) => u.name), get: (i: IncentiveEntry) => db.users.find((u) => u.id === i.userId)?.name ?? "" }] : [])]}
            empty={{ title: "No incentives yet", description: "Convert a lead you own into a confirmed booking to earn one." }} />
        </TabPanel>
        <TabPanel value="board">
          <Card>
            <CardHeader title="Conversion leaderboard" description="Earned = pending + approved + paid" />
            <ul className="divide-y divide-line">{board.map((b, i) => (
              <li key={b.u.id} className="flex items-center gap-3 px-4 py-3">
                <span className="w-6 text-center text-sm font-semibold text-muted">{i === 0 && b.earned > 0 ? <Trophy className="mx-auto h-4 w-4 text-amber" /> : i + 1}</span>
                <Avatar name={b.u.name} className="h-8 w-8" />
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{b.u.name}</p><Progress value={(b.earned / top) * 100} className="mt-1" /></div>
                <div className="text-right text-xs"><p className="text-sm font-semibold tabular-nums">{money(b.earned)}</p><p className="text-muted">{b.conversions} conversions · {b.rate}% lead win rate</p></div>
              </li>))}</ul>
          </Card>
        </TabPanel>
        {manage && (
          <TabPanel value="rules">
            <div className="mb-3 flex justify-end"><Button onClick={() => setRuleDlg({})}><Plus className="h-4 w-4" />New rule</Button></div>
            <div className="grid gap-3 md:grid-cols-2">
              {db.incentiveRules.map((r) => (
                <Card key={r.id} className="p-4">
                  <div className="flex items-start justify-between gap-2"><p className="font-semibold">{r.name}</p><Badge tone={r.active ? "success" : "neutral"}>{r.active ? "Active" : "Off"}</Badge></div>
                  <p className="mt-1 text-sm">{r.basis === "fixed" ? `${money(r.value)} per conversion` : `${r.value}% of booking value`}{r.cap ? `, capped at ${money(r.cap)}` : ""}</p>
                  <p className="mt-1 text-xs text-muted">Min booking {money(r.minBookingValue)} · {r.eventTypeIds.length ? r.eventTypeIds.map((t) => db.eventTypes.find((x) => x.id === t)?.name).join(", ") : "All event types"} · on {r.trigger === "booking" ? "booking confirmation" : "advance received"}</p>
                  <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" onClick={() => setRuleDlg({ rule: r })}>Edit</Button><Button size="sm" variant="ghost" onClick={() => saveIncentiveRule({ ...r, active: !r.active })}>{r.active ? "Disable" : "Enable"}</Button></div>
                </Card>
              ))}
              {db.incentiveRules.length === 0 && <EmptyState title="No rules" />}
            </div>
          </TabPanel>
        )}
      </TabsRoot>

      <FormDialog open={!!ruleDlg} onOpenChange={(o) => !o && setRuleDlg(null)} title={ruleDlg?.rule ? "Edit incentive rule" : "New incentive rule"} size="md"
        schema={z.object({ name: z.string().min(3, "Name the rule"), basis: z.enum(["fixed", "percent"]), fixedValue: z.number().int().min(0), pctValue: z.number().min(0).max(50), minBookingValue: z.number().int().min(0), cap: z.number().int().min(0), eventTypeId: z.string().optional(), active: z.boolean().optional() })}
        fields={[{ name: "name", label: "Rule name", required: true, span: 2 }, { name: "basis", label: "Basis", type: "select", required: true, options: [{ value: "fixed", label: "Fixed amount" }, { value: "percent", label: "% of booking value" }] },
          { name: "eventTypeId", label: "Event type (blank = all)", type: "select", options: db.eventTypes.map((t) => ({ value: t.id, label: t.name })) },
          { name: "fixedValue", label: "Fixed amount", type: "money", hint: "Used when basis is fixed" }, { name: "pctValue", label: "Percent", type: "number", step: 0.25, hint: "Used when basis is %" },
          { name: "minBookingValue", label: "Minimum booking value", type: "money" }, { name: "cap", label: "Cap per booking (0 = none)", type: "money" }, { name: "active", label: "Active", type: "checkbox" }]}
        defaultValues={{ name: ruleDlg?.rule?.name ?? "", basis: ruleDlg?.rule?.basis ?? "fixed", fixedValue: ruleDlg?.rule?.basis === "fixed" ? ruleDlg.rule.value : 500000, pctValue: ruleDlg?.rule?.basis === "percent" ? ruleDlg.rule.value : 1, minBookingValue: ruleDlg?.rule?.minBookingValue ?? 0, cap: ruleDlg?.rule?.cap ?? 0, eventTypeId: ruleDlg?.rule?.eventTypeIds[0] ?? "", active: ruleDlg?.rule?.active ?? true }}
        onSubmit={(v: any) => { const r = saveIncentiveRule({ id: ruleDlg?.rule?.id, name: v.name, basis: v.basis, value: v.basis === "fixed" ? v.fixedValue : v.pctValue, minBookingValue: v.minBookingValue, cap: v.cap, eventTypeIds: v.eventTypeId ? [v.eventTypeId] : [], active: v.active, trigger: "booking" }); if (!r.ok) return r.error; toast.success("Rule saved", "Applies to future conversions."); }} />
      <FormDialog open={manual} onOpenChange={setManual} title="Manual incentive entry" size="sm" description="For special cases (split credit, referral bonus). Still requires approval by someone else."
        schema={z.object({ userId: z.string().min(1), eventId: z.string().min(1, "Choose the booking"), amount: z.number().int().positive("Enter an amount"), note: z.string().min(3, "Explain the entry") })}
        fields={[{ name: "userId", label: "Staff", type: "select", required: true, options: db.users.filter((u) => u.active).map((u) => ({ value: u.id, label: u.name })) }, { name: "eventId", label: "Booking", type: "select", required: true, options: db.events.map((e) => ({ value: e.id, label: `${e.ref} · ${e.title}` })) }, { name: "amount", label: "Amount", type: "money", required: true }, { name: "note", label: "Reason", type: "textarea", required: true }]}
        defaultValues={{ userId: db.users[0]?.id, eventId: "", amount: 0, note: "" }}
        onSubmit={(v: any) => { const r = addManualIncentive(v); if (!r.ok) return r.error; toast.success("Entry added", "Pending approval."); }} />
    </>
  );
}
