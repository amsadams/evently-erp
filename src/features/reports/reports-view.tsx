"use client";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { addDays } from "date-fns";
import { FileText } from "lucide-react";
import { useDB } from "@/stores/db";
import { useCurrentUser } from "@/hooks/use-app";
import { REPORTS, type ReportChart, type ReportFilter, type ReportKpi, type ReportRow, type ValueKind } from "@/lib/calculations/analytics";
import { reportDoc } from "@/lib/documents/builders";
import { fmtDate, money, moneyCompact, moneyPlain, toISODate, todayISO } from "@/lib/formatting";
import { PageHeader } from "@/components/layout/page-header";
import { DataTable } from "@/components/tables/data-table";
import { usePreview } from "@/components/documents/doc-preview";
import { CountBarChart, Donut, MoneyBarChart } from "@/components/charts/charts";
import { Alert, Button, Card, CardHeader, EmptyState, Field, Input, Select, Stat } from "@/components/ui/primitives";
import type { DB } from "@/types";
import { cn } from "@/lib/utils";

const PDF_ROWS = 500;
type Period = "all" | "month" | "last90" | "fy" | "lastfy" | "custom";
const PERIODS: [Period, string][] = [["all", "All time"], ["month", "This month"], ["last90", "Last 90 days"], ["fy", "This financial year"], ["lastfy", "Last financial year"], ["custom", "Choose dates"]];

/** Financial years run April to March. */
function bounds(p: Period): { from: string; to: string } {
  const now = new Date(), y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  switch (p) {
    case "month": return { from: toISODate(new Date(now.getFullYear(), now.getMonth(), 1)), to: toISODate(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
    case "last90": return { from: toISODate(addDays(now, -89)), to: todayISO() };
    case "fy": return { from: `${y}-04-01`, to: `${y + 1}-03-31` };
    case "lastfy": return { from: `${y - 1}-04-01`, to: `${y}-03-31` };
    default: return { from: "", to: "" };
  }
}
const show = (v: string | number, k: ValueKind, full = true): string => k === "money" ? (full ? money(Number(v)) : moneyCompact(Number(v))) : k === "pct" ? `${v}%` : k === "date" ? fmtDate(String(v)) : k === "int" ? Number(v).toLocaleString("en-IN") : String(v);

export function ReportsView() {
  const db = useDB() as unknown as DB;
  const { can } = useCurrentUser();
  const router = useRouter();
  const wanted = useSearchParams().get("r");
  const [period, setPeriod] = React.useState<Period>("all");
  const [f, setF] = React.useState<ReportFilter>({ from: "", to: "", typeId: "", eventId: "" });
  const preview = usePreview();

  // A report the role can't see is never listed, computed or reachable by address.
  const allowed = REPORTS.filter((r) => !r.needs || can(r.needs));
  const report = allowed.find((r) => r.id === wanted) ?? allowed[0];
  const groups = [...new Set(allowed.map((r) => r.group))];
  const badDates = !!f.from && !!f.to && f.to < f.from;
  const result = React.useMemo(() => (report && !badDates ? report.run(db, f) : null), [report, db, f, badDates]);
  const open = (id: string) => router.replace(`/reports?r=${id}`, { scroll: false });
  if (!report) return <EmptyState title="No reports for your role" description="Ask an administrator for report access." />;

  const periodText = [f.from || f.to ? `${f.from ? fmtDate(f.from) : "Start"} to ${f.to ? fmtDate(f.to) : "today"}` : "All time", f.typeId && db.eventTypes.find((t) => t.id === f.typeId)?.name, f.eventId && db.events.find((e) => e.id === f.eventId)?.ref].filter(Boolean).join(", ");
  const columns: ColumnDef<ReportRow, unknown>[] = (result?.columns ?? []).map((c) => ({
    id: c.key, header: c.label, accessorFn: (r) => (c.kind === "money" ? Number(r[c.key]) / 100 : r[c.key]),
    cell: ({ row }) => <span className={cn(["text", "date"].includes(c.kind) ? "" : "tabular-nums", c.kind === "date" && "whitespace-nowrap", c.kind === "money" && Number(row.original[c.key]) < 0 && "text-danger")}>{show(row.original[c.key], c.kind)}</span>,
  }));
  const pdf = () => {
    if (!result) return;
    const cell = (v: string | number, k: ValueKind) => (k === "money" ? moneyPlain(Number(v)) : show(v, k));
    const doc = reportDoc(db, report.label, periodText, result.kpis.map((k) => [k.label, k.kind === "money" ? `Rs. ${moneyPlain(k.value)}` : show(k.value, k.kind)]), result.columns.map((c) => (c.kind === "money" ? `${c.label} (Rs.)` : c.label)), result.rows.slice(0, PDF_ROWS).map((r) => result.columns.map((c) => cell(r[c.key], c.kind))), result.columns.map((c) => (["text", "date"].includes(c.kind) ? "left" : "right")));
    preview.show({ ...doc, notes: [{ heading: "How this is measured", text: report.about }, ...(result.rows.length > PDF_ROWS ? [{ heading: "Rows", text: `First ${PDF_ROWS} of ${result.rows.length}. Export CSV for all rows.` }] : [])] });
  };

  return (
    <>
      <PageHeader title="Business analytics & reports" description="Sales, events, money, vendors, stock, team and clients." actions={<Button variant="outline" onClick={pdf} disabled={!result}><FileText className="h-4 w-4" />PDF</Button>} />
      <div className="grid items-start gap-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="Reports" className="hidden space-y-4 lg:sticky lg:top-20 lg:block">{groups.map((g) => (
          <div key={g}><p className="mb-1 px-2 text-xs text-muted">{g}</p><ul>{allowed.filter((r) => r.group === g).map((r) => <li key={r.id}><button type="button" aria-current={r.id === report.id ? "page" : undefined} onClick={() => open(r.id)} className={cn("w-full rounded-md px-2 py-1.5 text-left text-sm", r.id === report.id ? "bg-primary-soft font-semibold text-primary" : "hover:bg-subtle")}>{r.label}</button></li>)}</ul></div>))}</nav>
        <div className="min-w-0 space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Field label="Report" className="col-span-2 md:col-span-3 lg:hidden"><Select value={report.id} onChange={(e) => open(e.target.value)}>{groups.map((g) => <optgroup key={g} label={g}>{allowed.filter((r) => r.group === g).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</optgroup>)}</Select></Field>
            <Field label="Period" className="max-md:col-span-2"><Select value={period} onChange={(e) => { const p = e.target.value as Period; setPeriod(p); if (p !== "custom") setF((x) => ({ ...x, ...bounds(p) })); }}>{PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <Field label="Event type"><Select value={f.typeId} onChange={(e) => setF({ ...f, typeId: e.target.value })}><option value="">All types</option>{db.eventTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
            <Field label="Event"><Select value={f.eventId} onChange={(e) => setF({ ...f, eventId: e.target.value })}><option value="">All events</option>{db.events.map((e) => <option key={e.id} value={e.id}>{e.ref}, {e.title}</option>)}</Select></Field>
            {period === "custom" && <><Field label="From"><Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field><Field label="To"><Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field></>}
          </div>
          <div><h2 className="text-lg font-semibold">{report.label}</h2><p className="mt-0.5 max-w-3xl text-sm text-muted">{report.about}</p></div>
          {badDates && <Alert tone="danger">The end date is before the start date.</Alert>}
          {result && <>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">{result.kpis.map((k) => <Stat key={k.label} label={k.label} value={show(k.value, k.kind, false)} tone={k.tone} sub={<KpiNote kpi={k} />} />)}</div>
            <div className={cn("grid gap-4", result.charts.length > 1 && "xl:grid-cols-2")}>{result.charts.map((ch) => <Card key={ch.title} className="min-w-0"><CardHeader title={ch.title} /><div className="p-4"><Chart chart={ch} /></div></Card>)}</div>
            <DataTable key={report.id} data={result.rows} columns={columns} csvName={`report-${report.id}`} searchText={(r) => Object.values(r).join(" ")} empty={{ title: "Nothing in this period", description: "Choose a longer period or clear the event filters." }} />
          </>}
        </div>
      </div>
      {preview.node}
    </>
  );
}

function KpiNote({ kpi: k }: { kpi: ReportKpi }) {
  if (k.previous === undefined) return <>{k.hint ?? ""}</>;
  const change = k.previous ? Math.round(((k.value - k.previous) / Math.abs(k.previous)) * 100) : null;
  return <>{change === null ? (k.value ? "None in the period before" : "No change") : change === 0 ? "Same as the period before" : `${change > 0 ? "Up" : "Down"} ${Math.abs(change)}% on the period before`}{k.hint && `. ${k.hint}`}</>;
}

function Chart({ chart: c }: { chart: ReportChart }) {
  if (c.kind === "money") return <MoneyBarChart data={c.data} series={c.series} />;
  if (c.kind === "share") return <Donut data={c.data} money={c.money} />;
  const some = c.data.some((d) => d.value);
  return <CountBarChart layout="horizontal" label={c.unit} height={Math.max(140, c.data.length * 34 + 30)} data={some ? c.data : []} />;
}
