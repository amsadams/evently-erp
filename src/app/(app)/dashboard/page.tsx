"use client";
import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle, ArrowDown, ArrowRight, ArrowUp, CalendarCheck, CheckSquare, Clock, Eye, EyeOff, FileSignature, Flame, Hourglass, IndianRupee, Landmark, Layers, LayoutGrid, MapPinCheck, Percent,
  RotateCcw, Snowflake, Star, Sun, TrendingUp, Trophy, Wallet, Briefcase, Store,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { useDB } from "@/stores/db";
import { useCurrentUser } from "@/hooks/use-app";
import { saveDashboardLayout } from "@/services/crm2";
import { RANGES, dashboardMetrics, monthlySeries, upcomingPayments, type RangeKey } from "@/lib/calculations/metrics";
import { allConflicts } from "@/lib/calculations/conflicts";
import { moneyCompact, money, fmtDate, ago, todayISO } from "@/lib/formatting";
import { PageHeader } from "@/components/layout/page-header";
import { Badge, Button, Card, CardHeader, EmptyState, Select, Stat, StatusBadge } from "@/components/ui/primitives";
import { Sheet, toast } from "@/components/ui/overlays";
import { CountBarChart, Donut, MoneyBarChart } from "@/components/charts/charts";
import { MiniCalendar } from "@/features/calendar/mini-calendar";
import { EVENT_STATUSES, type DashboardWidgetPref, type DB } from "@/types";
import { cn } from "@/lib/utils";

type Size = DashboardWidgetPref["size"];
interface WidgetDef { id: string; title: string; defaultSize: Size; defaultVisible?: boolean; render: () => React.ReactNode }
const SPAN: Record<Size, string> = { sm: "lg:col-span-1", md: "lg:col-span-2", lg: "lg:col-span-3" };

export default function DashboardPage() {
  const db = useDB() as unknown as DB;
  const { user, can } = useCurrentUser();
  const [range, setRange] = React.useState<RangeKey>("all");
  const [typeId, setTypeId] = React.useState("");
  const [customize, setCustomize] = React.useState(false);
  const m = React.useMemo(() => dashboardMetrics(db, range, typeId || undefined), [db, range, typeId]);
  const payments = React.useMemo(() => upcomingPayments(db), [db]);
  const series = React.useMemo(() => monthlySeries(db, m.events), [db, m.events]);
  const conflicts = React.useMemo(() => allConflicts(db), [db]);
  const today = todayISO();
  const finance = can("finance.read");
  const milestones = m.events.flatMap((e) => e.milestones.filter((x) => !x.done).map((x) => ({ ...x, event: e }))).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  const pipeline = EVENT_STATUSES.map((s) => ({ name: s, value: m.events.filter((e) => e.status === s).length })).filter((x) => x.value > 0);
  const byType = db.eventTypes.map((t) => ({ name: t.name, value: m.events.filter((e) => e.typeId === t.id).length })).filter((x) => x.value > 0);
  const nextEvents = m.events.filter((e) => e.endDate >= today && !["Cancelled", "Completed"].includes(e.status)).sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(0, 5);
  const myAtt = db.attendance.find((a) => a.userId === user.id && a.date === today);
  const meetings = db.meetings.filter((x) => x.date >= today && x.status === "Scheduled").sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 5);
  const openLeads = db.leads.filter((l) => !["Won", "Lost"].includes(l.stage));
  const myInc = db.incentives.filter((i) => i.userId === user.id && i.status !== "Rejected");
  const rated = db.feedback.filter((f) => f.response);

  const widgets: WidgetDef[] = [
    { id: "kpis", title: "Key metrics", defaultSize: "lg", render: () => (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat href="/events" label="Active events" value={m.active} icon={<Briefcase className="h-4 w-4" />} sub="Confirmed / in progress" />
        <Stat href="/calendar" label="Upcoming events" value={m.upcoming} icon={<CalendarCheck className="h-4 w-4" />} sub="From today" />
        <Stat href="/events" label="In planning" value={m.planning} icon={<Layers className="h-4 w-4" />} sub="Enquiry + planning" />
        <Stat href="/events" label="Completed" value={m.completed} icon={<CheckSquare className="h-4 w-4" />} />
        <Stat href="/quotations" label="Pending client approvals" value={m.pendingApprovals} tone={m.pendingApprovals ? "warning" : undefined} icon={<FileSignature className="h-4 w-4" />} sub="Quotes in review / sent" />
        <Stat href="/procurement" label="Pending vendor confirmations" value={m.pendingVendors} tone={m.pendingVendors ? "warning" : undefined} icon={<Store className="h-4 w-4" />} />
        {finance && <>
          <Stat href="/invoices" label="Client receivables" value={moneyCompact(m.receivables)} basis="Outstanding" tone={m.receivables ? "danger" : undefined} icon={<Landmark className="h-4 w-4" />} sub="Issued tax invoices" />
          <Stat href="/finance" label="Vendor payables" value={moneyCompact(m.payables)} basis="Outstanding" icon={<Wallet className="h-4 w-4" />} sub="Approved bills unpaid" />
          <Stat href="/finance" label="Est. revenue" value={moneyCompact(m.estRevenue)} basis="Estimated" icon={<TrendingUp className="h-4 w-4" />} />
          <Stat href="/finance" label="Est. expenses" value={moneyCompact(m.estExpenses)} basis="Committed" icon={<IndianRupee className="h-4 w-4" />} sub="Vendors + expenses" />
          <Stat href="/finance" label="Actual profit (completed)" value={moneyCompact(m.actualProfit)} basis="Invoiced − bills − exp." tone={m.actualProfit < 0 ? "danger" : "success"} icon={<Percent className="h-4 w-4" />} sub={`${m.actualMargin.toFixed(1)}% margin`} />
        </>}
        <Stat href="/tasks" label="Tasks due today / overdue" value={`${m.dueToday} / ${m.overdue}`} tone={m.overdue ? "danger" : undefined} icon={<Clock className="h-4 w-4" />} />
      </div>) },
    { id: "attendance", title: "My attendance", defaultSize: "sm", render: () => (
      <Card className="h-full"><CardHeader title="My attendance today" action={<MapPinCheck className="h-4 w-4 text-muted" />} />
        <div className="space-y-3 p-4 text-sm">
          {myAtt?.checkIn ? <p>In at <strong>{format(parseISO(myAtt.checkIn.at), "hh:mm a")}</strong>{myAtt.checkOut && <> · out <strong>{format(parseISO(myAtt.checkOut.at), "hh:mm a")}</strong></>} <StatusBadge status={myAtt.status} className="ml-1" /></p> : <p className="text-muted">Not checked in yet.</p>}
          <Link href="/attendance"><Button size="sm" className="w-full">{myAtt?.checkIn && !myAtt.checkOut ? "Check out" : myAtt?.checkOut ? "View attendance" : "Check in now"}</Button></Link>
        </div></Card>) },
    { id: "meetings", title: "Upcoming meetings", defaultSize: "sm", render: () => (
      <Card className="h-full"><CardHeader title="Upcoming meetings" action={<Link href="/meetings" className="text-xs font-medium text-primary">All →</Link>} />
        {meetings.length === 0 ? <EmptyState title="No meetings scheduled" /> : <ul className="divide-y divide-line">{meetings.map((x) => <li key={x.id}><Link href="/meetings" className="flex items-center gap-3 px-4 py-2.5 hover:bg-canvas"><span className="w-12 shrink-0 text-center"><span className="block text-[10px] font-semibold uppercase text-muted">{x.date === today ? "Today" : fmtDate(x.date, "dd MMM")}</span><span className="text-sm font-semibold">{x.start}</span></span><span className="min-w-0 flex-1 truncate text-sm">{x.title}</span></Link></li>)}</ul>}</Card>) },
    { id: "leads", title: "Lead temperature", defaultSize: "sm", render: () => (
      <Card className="h-full"><CardHeader title="Open leads" action={<Link href="/leads" className="text-xs font-medium text-primary">Pipeline →</Link>} />
        <div className="grid grid-cols-3 gap-2 p-4 text-center">
          {([["Hot", Flame, "text-danger bg-danger-soft"], ["Warm", Sun, "text-warning bg-warning-soft"], ["Cold", Snowflake, "text-info bg-info-soft"]] as const).map(([t, Icon, cls]) => (
            <Link key={t} href="/leads" className={cn("rounded-lg p-3", cls)}><Icon className="mx-auto h-5 w-5" /><p className="mt-1 text-xl font-bold">{openLeads.filter((l) => (l.temperature ?? "Warm") === t).length}</p><p className="text-[11px] font-medium">{t}</p></Link>))}
        </div>
        <p className="px-4 pb-4 text-xs text-muted">{openLeads.filter((l) => l.followUpAt && l.followUpAt <= today).length} follow-ups due · {moneyCompact(openLeads.reduce((s, l) => s + l.budget, 0))} pipeline</p></Card>) },
    { id: "incentives", title: "My incentives", defaultSize: "sm", render: () => (
      <Card className="h-full"><CardHeader title="My incentives" action={<Trophy className="h-4 w-4 text-amber" />} />
        <div className="grid grid-cols-2 gap-2 p-4 text-sm"><div><p className="text-xs text-muted">Earned</p><p className="text-lg font-semibold">{money(myInc.reduce((s, i) => s + i.amount, 0))}</p></div><div><p className="text-xs text-muted">Paid</p><p className="text-lg font-semibold text-success">{money(myInc.filter((i) => i.status === "Paid").reduce((s, i) => s + i.amount, 0))}</p></div>
          <Link href="/incentives" className="col-span-2 text-xs font-medium text-primary">{myInc.filter((i) => i.status === "Pending").length} pending approval →</Link></div></Card>) },
    { id: "revenue", title: "Revenue vs costs chart", defaultSize: "md", render: () => (
      <Card className="h-full"><CardHeader title="Estimated revenue vs committed costs" description="By event start month" />
        <div className="p-4"><MoneyBarChart data={series} series={[{ key: "Revenue", label: "Est. revenue" }, { key: "Costs", label: "Committed costs", color: "var(--amber)" }]} xKey="month" /></div></Card>) },
    { id: "pipeline", title: "Event pipeline", defaultSize: "sm", render: () => <Card className="h-full"><CardHeader title="Event pipeline" description="Status breakdown" /><div className="p-4"><Donut data={pipeline} /></div></Card> },
    { id: "payments", title: "Payment deadlines", defaultSize: "sm", render: () => (
      <Card className="h-full"><CardHeader title="Upcoming payment deadlines" action={<Link href="/invoices" className="text-xs font-medium text-primary">All →</Link>} />
        {payments.length === 0 ? <EmptyState title="Nothing due" description="No client or vendor payments in the next 3 weeks." /> : (
          <ul className="divide-y divide-line">{payments.slice(0, 6).map((p) => (
            <li key={p.id}><Link href={p.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-canvas">
              <span className={cn("h-8 w-1 rounded-full", p.kind === "receivable" ? "bg-success" : "bg-warning")} aria-hidden />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{p.label}</span><span className="block text-xs text-muted">{p.kind === "receivable" ? "Receive" : "Pay"} · {p.sub}</span></span>
              <span className="text-right"><span className="block text-sm font-semibold tabular-nums">{moneyCompact(p.amount)}</span><span className={cn("block text-xs", p.overdue ? "font-medium text-danger" : "text-muted")}>{p.overdue ? "Overdue · " : ""}{fmtDate(p.due, "dd MMM")}</span></span>
            </Link></li>))}</ul>)}</Card>) },
    { id: "milestones", title: "Upcoming milestones", defaultSize: "sm", render: () => (
      <Card className="h-full"><CardHeader title="Upcoming milestones" />
        {milestones.length === 0 ? <EmptyState title="No open milestones" /> : <ul className="divide-y divide-line">{milestones.map((x) => (
          <li key={x.id}><Link href={`/events/${x.event.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-canvas"><Hourglass className={cn("h-4 w-4", x.date < today ? "text-danger" : "text-muted")} />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{x.title}</span><span className="block truncate text-xs text-muted">{x.event.ref} · {x.event.title}</span></span>
            <span className={cn("text-xs", x.date < today ? "font-medium text-danger" : "text-muted")}>{fmtDate(x.date, "dd MMM")}</span></Link></li>))}</ul>}</Card>) },
    { id: "calendar", title: "Calendar preview", defaultSize: "sm", render: () => <Card className="h-full"><CardHeader title="Calendar preview" action={<Link href="/calendar" className="text-xs font-medium text-primary">Open →</Link>} /><div className="p-3"><MiniCalendar events={m.events} /></div></Card> },
    { id: "next", title: "Next events", defaultSize: "md", render: () => (
      <Card className="h-full"><CardHeader title="Next events" action={<Link href="/events" className="text-xs font-medium text-primary">All events →</Link>} />
        <ul className="divide-y divide-line">{nextEvents.map((e) => (
          <li key={e.id}><Link href={`/events/${e.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas">
            <div className="w-12 shrink-0 rounded-lg bg-primary-soft py-1 text-center text-primary"><p className="text-[10px] font-semibold uppercase">{fmtDate(e.startDate, "MMM")}</p><p className="text-lg font-bold leading-none">{fmtDate(e.startDate, "dd")}</p></div>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{e.title}</span><span className="block truncate text-xs text-muted">{e.ref} · {e.venue} · {e.guests} guests</span></span>
            <StatusBadge status={e.status} /><ArrowRight className="hidden h-4 w-4 text-muted sm:block" /></Link></li>))}
          {nextEvents.length === 0 && <EmptyState title="No upcoming events in this view" />}</ul></Card>) },
    { id: "bytype", title: "Events by type", defaultSize: "sm", render: () => <Card className="h-full"><CardHeader title="Events by type" /><div className="p-3"><CountBarChart data={byType} layout="horizontal" height={190} /></div></Card> },
    { id: "feedback", title: "Client feedback", defaultSize: "sm", defaultVisible: true, render: () => (
      <Card className="h-full"><CardHeader title="Client feedback" action={<Link href="/feedback" className="text-xs font-medium text-primary">All →</Link>} />
        <div className="p-4 text-sm">{rated.length ? <><p className="flex items-center gap-1 text-2xl font-bold">{(rated.reduce((s, f) => s + f.response!.overall, 0) / rated.length).toFixed(1)}<Star className="h-5 w-5 fill-amber text-amber" /></p><p className="text-xs text-muted">{rated.length} responses</p>{rated[0].response!.testimonial && <p className="mt-2 line-clamp-3 italic text-muted">“{rated[0].response!.testimonial}”</p>}</> : <p className="text-muted">No feedback yet.</p>}</div></Card>) },
    { id: "activity", title: "Recent activity", defaultSize: "lg", render: () => (
      <Card><CardHeader title="Recent activity" description="Audit timeline of changes across modules" />
        <ul className="divide-y divide-line">{db.audit.slice(0, 8).map((a) => (
          <li key={a.id} className="flex items-start gap-3 px-4 py-2.5 text-sm"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
            <span className="min-w-0 flex-1">{a.summary}<span className="block text-xs text-muted">{db.users.find((u) => u.id === a.userId)?.name} · {a.entity}</span></span><span className="shrink-0 text-xs text-muted">{ago(a.at)}</span></li>))}</ul></Card>) },
  ];

  const defaults: DashboardWidgetPref[] = widgets.map((w) => ({ id: w.id, visible: w.defaultVisible ?? true, size: w.defaultSize }));
  const saved = db.dashboardLayouts?.[user.id];
  const layout: DashboardWidgetPref[] = saved ? [...saved.filter((p) => widgets.some((w) => w.id === p.id)), ...defaults.filter((d) => !saved.some((p) => p.id === d.id))] : defaults;
  const [draft, setDraft] = React.useState(layout);
  React.useEffect(() => { if (customize) setDraft(layout); }, [customize]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHeader title={`Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 17 ? "afternoon" : "evening"}, ${user.name.split(" ")[0]}`} description="Your pipeline, collections, vendor commitments and team at a glance."
        actions={<>
          <Select aria-label="Date range" className="w-auto" value={range} onChange={(e) => setRange(e.target.value as RangeKey)}>{RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select>
          <Select aria-label="Event type" className="w-auto" value={typeId} onChange={(e) => setTypeId(e.target.value)}><option value="">All event types</option>{db.eventTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          <Button variant="outline" onClick={() => setCustomize(true)}><LayoutGrid className="h-4 w-4" />Customise</Button>
        </>} />
      {conflicts.length > 0 && (
        <Link href="/calendar" className="mb-4 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning hover:brightness-95">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span><strong>{conflicts.length} scheduling or stock conflict{conflicts.length > 1 ? "s" : ""}</strong> need attention — {conflicts[0].message}</span>
        </Link>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        {layout.filter((p) => p.visible).map((p) => { const w = widgets.find((x) => x.id === p.id)!; return <div key={p.id} className={cn("min-w-0", SPAN[p.size])}>{w.render()}</div>; })}
      </div>
      {layout.every((p) => !p.visible) && <Card><EmptyState title="Your dashboard is empty" description="Use Customise to show widgets." action={<Button onClick={() => setCustomize(true)}>Customise</Button>} /></Card>}

      <Sheet open={customize} onOpenChange={setCustomize} title="Customise dashboard" description="Show, hide, reorder and resize widgets. Saved for your account." width="max-w-md"
        footer={<><Button variant="ghost" onClick={() => setDraft(defaults)}><RotateCcw className="h-4 w-4" />Default</Button><Button onClick={() => { saveDashboardLayout(user.id, draft); toast.success("Dashboard saved"); setCustomize(false); }}>Save layout</Button></>}>
        <ol className="space-y-2">{draft.map((p, i) => { const w = widgets.find((x) => x.id === p.id)!; return (
          <li key={p.id} className={cn("flex items-center gap-2 rounded-lg border border-line p-2", !p.visible && "opacity-60")}>
            <button aria-label={p.visible ? `Hide ${w.title}` : `Show ${w.title}`} onClick={() => setDraft((d) => d.map((x, j) => (j === i ? { ...x, visible: !x.visible } : x)))} className="rounded p-1 text-muted hover:bg-subtle">{p.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</button>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{w.title}</span>
            <select aria-label={`Size of ${w.title}`} value={p.size} onChange={(e) => setDraft((d) => d.map((x, j) => (j === i ? { ...x, size: e.target.value as Size } : x)))} className="h-8 rounded-md border border-line bg-surface px-1.5 text-xs"><option value="sm">⅓ width</option><option value="md">⅔ width</option><option value="lg">Full width</option></select>
            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Move ${w.title} up`} disabled={i === 0} onClick={() => setDraft((d) => { const n = [...d]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}><ArrowUp className="h-3.5 w-3.5" /></Button>
            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Move ${w.title} down`} disabled={i === draft.length - 1} onClick={() => setDraft((d) => { const n = [...d]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })}><ArrowDown className="h-3.5 w-3.5" /></Button>
          </li>); })}</ol>
        <Badge tone="neutral" dot={false} className="mt-3">Widgets stack in one column on phones.</Badge>
      </Sheet>
    </>
  );
}
