import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { EVENT_STATUSES, type DB, type EventRecord, type PermissionCode } from "@/types";
import { toISODate, todayISO } from "../formatting";
import { assignmentTotal, billPaid, COMMITTED_STATUSES, eventFinancials, invoiceBalance, invoiceStatus, quoteTotal } from "./finance";
import { bookedQty, held, usableStock } from "./inventory";
import { agreementQuotedTotal } from "./quote";
import { bookingTotal, rentalDays } from "./rentals";
import { funnelBucket, isOverdue } from "./tasks";

/**
 * Business reports as data (pure). A report returns headline figures, chart data and rows; one view renders them all,
 * and the same result feeds the CSV and PDF exports. Money stays in integer paise.
 */
export type ValueKind = "text" | "money" | "int" | "pct" | "date" | "decimal";
export interface ReportColumn { key: string; label: string; kind: ValueKind }
export interface ReportKpi { label: string; value: number; kind: ValueKind; previous?: number; hint?: string; tone?: "danger" | "warning" | "success" }
export type ReportChart =
  | { title: string; kind: "money"; data: Record<string, string | number>[]; series: { key: string; label: string; color?: string }[] }
  | { title: string; kind: "count"; data: { name: string; value: number }[]; unit?: string }
  | { title: string; kind: "share"; data: { name: string; value: number }[]; money?: boolean };
export type ReportRow = Record<string, string | number>;
export interface ReportResult { kpis: ReportKpi[]; charts: ReportChart[]; columns: ReportColumn[]; rows: ReportRow[] }
export interface ReportFilter { from: string; to: string; typeId: string; eventId: string }
export interface ReportDef { id: string; group: string; label: string; about: string; needs?: PermissionCode; run: (db: DB, f: ReportFilter) => ReportResult }

/* ---------- helpers ---------- */
const c = (key: string, label: string, kind: ValueKind = "text"): ReportColumn => ({ key, label, kind });
const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
export const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);
const avg = (xs: number[]) => (xs.length ? Math.round((sum(xs, (x) => x) / xs.length) * 10) / 10 : 0);
const within = (f: ReportFilter) => (date?: string) => { const d = (date ?? "").slice(0, 10); return !!d && (!f.from || d >= f.from) && (!f.to || d <= f.to); };
const eventsIn = (db: DB, f: ReportFilter) => db.events.filter((e) => (!f.from || e.endDate >= f.from) && (!f.to || e.startDate <= f.to) && (!f.typeId || e.typeId === f.typeId) && (!f.eventId || e.id === f.eventId));
/** Records tied to an event follow the event filters; the date test uses the record's own date. */
const eventOk = (db: DB, f: ReportFilter) => { const all = !f.typeId && !f.eventId; const ids = new Set(db.events.filter((e) => (!f.typeId || e.typeId === f.typeId) && (!f.eventId || e.id === f.eventId)).map((e) => e.id)); return (id?: string) => all || (!!id && ids.has(id)); };
const name = (xs: { id: string; name: string }[], id?: string) => xs.find((x) => x.id === id)?.name ?? "";
const eventRef = (db: DB, id?: string) => db.events.find((e) => e.id === id)?.ref ?? "Company";
const month = (d: string) => d.slice(0, 7);
const monthLabel = (k: string) => format(parseISO(`${k}-01`), "MMM yy");
function tally<T>(xs: T[], key: (x: T) => string, value: (x: T) => number = () => 1) {
  const m = new Map<string, number>();
  for (const x of xs) { const k = key(x); m.set(k, (m.get(k) ?? 0) + value(x)); }
  return [...m].map(([n, v]) => ({ name: n, value: v })).filter((x) => x.value).sort((a, b) => b.value - a.value);
}
const isTax = (t: string) => t === "Tax Invoice" || t === "Bill of Supply";
const AGE = ["Not due", "1 to 30 days", "31 to 60 days", "61 to 90 days", "Over 90 days"];
export function ageBucket(due: string, today = todayISO()) { const d = differenceInCalendarDays(parseISO(today), parseISO(due)); return AGE[d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : d <= 90 ? 3 : 4]; }
/** Net Promoter Score: promoters (9–10) minus detractors (0–6), as a share of all answers. */
export const netPromoter = (scores: number[]) => (scores.length ? Math.round(((scores.filter((s) => s >= 9).length - scores.filter((s) => s <= 6).length) / scores.length) * 100) : 0);
/** The equally long period just before the chosen one. */
export function previousPeriod(f: ReportFilter): ReportFilter | null {
  if (!f.from || !f.to || f.to < f.from) return null;
  const days = differenceInCalendarDays(parseISO(f.to), parseISO(f.from)) + 1;
  return { ...f, from: toISODate(addDays(parseISO(f.from), -days)), to: toISODate(addDays(parseISO(f.from), -1)) };
}
const estimate = (db: DB, es: EventRecord[]) => es.filter((e) => e.status !== "Cancelled").map((e) => { const f = eventFinancials(db, e); return { e, f, costs: f.vendorCommitted + f.expensesRecorded }; });
const cashIn = (db: DB, f: ReportFilter) => { const d = within(f), ok = eventOk(db, f); return db.payments.filter((p) => d(p.date) && ok(p.eventId)); };
const signed = (p: DB["payments"][number]) => (p.category === "client" ? p.amount : p.category === "refund" ? -p.amount : 0);

/* ---------- reports ---------- */
export const REPORTS: ReportDef[] = [
  {
    id: "overview", group: "Overview", label: "Business overview", needs: "finance.read",
    about: "Revenue and cost are estimates for events held in the period. Collected is client money received in the period, less refunds. Changes compare with the period just before.",
    run: (db, f) => {
      const at = (x: ReportFilter) => {
        const fin = estimate(db, eventsIn(db, x)), d = within(x);
        const leads = db.leads.filter((l) => d(l.createdAt) && (!x.typeId || l.eventTypeId === x.typeId));
        const revenue = sum(fin, (r) => r.f.estimatedRevenue), profit = sum(fin, (r) => r.f.estimatedProfit);
        return { events: fin.length, revenue, profit, margin: pct(profit, revenue), collected: sum(cashIn(db, x), signed), leads: leads.length, won: pct(leads.filter((l) => l.stage === "Won").length, leads.filter((l) => ["Won", "Lost"].includes(l.stage)).length) };
      };
      const now = at(f), prev = previousPeriod(f), was = prev ? at(prev) : null;
      const fin = estimate(db, eventsIn(db, f));
      const months = [...new Set(fin.map((r) => month(r.e.startDate)))].sort().map((k) => { const rs = fin.filter((r) => month(r.e.startDate) === k); return { name: monthLabel(k), Revenue: sum(rs, (r) => r.f.estimatedRevenue), Cost: sum(rs, (r) => r.costs) }; });
      const rows = db.eventTypes.map((t) => { const rs = fin.filter((r) => r.e.typeId === t.id); const rev = sum(rs, (r) => r.f.estimatedRevenue), p = sum(rs, (r) => r.f.estimatedProfit); return { type: t.name, events: rs.length, guests: sum(rs, (r) => r.e.guests), revenue: rev, average: rs.length ? Math.round(rev / rs.length) : 0, profit: p, margin: pct(p, rev) }; }).filter((r) => r.events);
      return {
        kpis: [
          { label: "Estimated revenue", value: now.revenue, kind: "money", previous: was?.revenue }, { label: "Estimated profit", value: now.profit, kind: "money", previous: was?.profit, hint: `${now.margin}% margin` },
          { label: "Collected", value: now.collected, kind: "money", previous: was?.collected }, { label: "Events", value: now.events, kind: "int", previous: was?.events },
          { label: "New leads", value: now.leads, kind: "int", previous: was?.leads }, { label: "Lead win rate", value: now.won, kind: "pct", hint: "Won, out of leads closed" },
        ],
        charts: [{ title: "Revenue and cost by event month", kind: "money", data: months, series: [{ key: "Revenue", label: "Est. revenue" }, { key: "Cost", label: "Cost", color: "var(--amber)" }] }, { title: "Revenue by event type", kind: "share", money: true, data: tally(rows, (r) => r.type, (r) => r.revenue) }],
        columns: [c("type", "Event type"), c("events", "Events", "int"), c("guests", "Guests", "int"), c("revenue", "Est. revenue", "money"), c("average", "Average per event", "money"), c("profit", "Est. profit", "money"), c("margin", "Margin", "pct")], rows,
      };
    },
  },
  {
    id: "monthly", group: "Overview", label: "Month by month", needs: "finance.read", about: "Events, estimated revenue and cost, by the month an event starts.",
    run: (db, f) => {
      const fin = estimate(db, eventsIn(db, f));
      const rows = [...new Set(fin.map((r) => month(r.e.startDate)))].sort().map((k) => { const rs = fin.filter((r) => month(r.e.startDate) === k); const revenue = sum(rs, (r) => r.f.estimatedRevenue), costs = sum(rs, (r) => r.costs); return { month: monthLabel(k), events: rs.length, revenue, costs, profit: revenue - costs, margin: pct(revenue - costs, revenue) }; });
      const best = [...rows].sort((a, b) => b.revenue - a.revenue)[0];
      return {
        kpis: [{ label: "Months with events", value: rows.length, kind: "int" }, { label: "Average monthly revenue", value: rows.length ? Math.round(sum(rows, (r) => r.revenue) / rows.length) : 0, kind: "money" }, { label: "Best month", value: best?.revenue ?? 0, kind: "money", hint: best?.month }],
        charts: [{ title: "Estimated profit", kind: "money", data: rows.map((r) => ({ name: r.month, Profit: r.profit })), series: [{ key: "Profit", label: "Est. profit" }] }, { title: "Events", kind: "count", data: rows.map((r) => ({ name: r.month, value: r.events })) }],
        columns: [c("month", "Month"), c("events", "Events", "int"), c("revenue", "Est. revenue", "money"), c("costs", "Cost", "money"), c("profit", "Est. profit", "money"), c("margin", "Margin", "pct")], rows,
      };
    },
  },
  {
    id: "leads", group: "Sales and CRM", label: "Lead sources", needs: "clients.read", about: "Leads by the date they were added. Win rate counts only leads marked won or lost.",
    run: (db, f) => {
      const d = within(f), leads = db.leads.filter((l) => d(l.createdAt) && (!f.typeId || l.eventTypeId === f.typeId));
      const open = leads.filter((l) => !["Won", "Lost"].includes(l.stage)), won = leads.filter((l) => l.stage === "Won"), lost = leads.filter((l) => l.stage === "Lost");
      const rows = [...new Set(leads.map((l) => l.source || "Not recorded"))].map((s) => { const ls = leads.filter((l) => (l.source || "Not recorded") === s), w = ls.filter((l) => l.stage === "Won"); return { source: s, leads: ls.length, open: ls.filter((l) => open.includes(l)).length, won: w.length, lost: ls.filter((l) => l.stage === "Lost").length, rate: pct(w.length, ls.filter((l) => !open.includes(l)).length), value: sum(w, (l) => l.budget) }; });
      return {
        kpis: [{ label: "Leads", value: leads.length, kind: "int" }, { label: "Open value", value: sum(open, (l) => l.budget), kind: "money", hint: `${open.length} open` }, { label: "Win rate", value: pct(won.length, won.length + lost.length), kind: "pct" }, { label: "Hot and open", value: open.filter((l) => l.temperature === "Hot").length, kind: "int" }],
        charts: [{ title: "Leads by stage", kind: "count", data: ["New", "Contacted", "Proposal", "Negotiation", "Won", "Lost"].map((s) => ({ name: s, value: leads.filter((l) => l.stage === s).length })) }, { title: "Leads by source", kind: "count", data: tally(leads, (l) => l.source || "Not recorded") }, ...(lost.some((l) => l.lostReason) ? [{ title: "Why leads were lost", kind: "count" as const, data: tally(lost, (l) => l.lostReason || "No reason given") }] : [])],
        columns: [c("source", "Source"), c("leads", "Leads", "int"), c("open", "Open", "int"), c("won", "Won", "int"), c("lost", "Lost", "int"), c("rate", "Win rate", "pct"), c("value", "Won value", "money")], rows,
      };
    },
  },
  {
    id: "sales-team", group: "Sales and CRM", label: "Sales by person", needs: "clients.read", about: "Leads by owner. Follow-ups overdue are open leads whose follow-up date has passed.",
    run: (db, f) => {
      const d = within(f), leads = db.leads.filter((l) => d(l.createdAt) && (!f.typeId || l.eventTypeId === f.typeId)), today = todayISO();
      const rows = [...db.users.map((u) => ({ id: u.id as string | undefined, name: u.name })), { id: undefined, name: "Unassigned" }].map((u) => { const ls = leads.filter((l) => (u.id ? l.ownerId === u.id : !l.ownerId)), w = ls.filter((l) => l.stage === "Won"), closed = ls.filter((l) => ["Won", "Lost"].includes(l.stage)); return { owner: u.name, leads: ls.length, won: w.length, rate: pct(w.length, closed.length), value: sum(w, (l) => l.budget), pipeline: sum(ls.filter((l) => !closed.includes(l)), (l) => l.budget), overdue: ls.filter((l) => !closed.includes(l) && !!l.followUpAt && l.followUpAt < today).length }; }).filter((r) => r.leads);
      return {
        kpis: [{ label: "People with leads", value: rows.filter((r) => r.owner !== "Unassigned").length, kind: "int" }, { label: "Won value", value: sum(rows, (r) => r.value), kind: "money" }, { label: "Follow-ups overdue", value: sum(rows, (r) => r.overdue), kind: "int", tone: sum(rows, (r) => r.overdue) ? "danger" : undefined }],
        charts: [{ title: "Won and open value", kind: "money", data: rows.map((r) => ({ name: r.owner.split(" ")[0], Won: r.value, Open: r.pipeline })), series: [{ key: "Won", label: "Won" }, { key: "Open", label: "Open", color: "var(--amber)" }] }],
        columns: [c("owner", "Person"), c("leads", "Leads", "int"), c("won", "Won", "int"), c("rate", "Win rate", "pct"), c("value", "Won value", "money"), c("pipeline", "Open value", "money"), c("overdue", "Follow-ups overdue", "int")], rows,
      };
    },
  },
  {
    id: "quotes", group: "Sales and CRM", label: "Quotations", needs: "quotes.read", about: "Quotations by the date they were created. Accepted means approved or converted to a booking or invoice.",
    run: (db, f) => {
      const d = within(f), ok = eventOk(db, f), qs = db.quotations.filter((q) => d(q.createdAt) && ok(q.eventId));
      const yes = qs.filter((q) => ["Approved", "Converted"].includes(q.status)), no = qs.filter((q) => ["Rejected", "Expired"].includes(q.status));
      const took = (q: (typeof qs)[number]) => (q.sentAt && q.decidedAt ? Math.max(0, differenceInCalendarDays(parseISO(q.decidedAt), parseISO(q.sentAt))) : null);
      const rows = qs.map((q) => ({ ref: q.ref, client: name(db.clients, q.clientId), title: q.title, status: q.status, version: q.version, value: quoteTotal(q), valid: q.validUntil }));
      return {
        kpis: [{ label: "Quotations", value: qs.length, kind: "int" }, { label: "Quoted value", value: sum(rows, (r) => r.value), kind: "money" }, { label: "Acceptance rate", value: pct(yes.length, yes.length + no.length), kind: "pct", hint: "Of those decided" }, { label: "Days to decide", value: avg(qs.map(took).filter((x): x is number => x !== null)), kind: "decimal", hint: "Average, sent to decision" }],
        charts: [{ title: "Value by status", kind: "share", money: true, data: tally(rows, (r) => r.status, (r) => r.value) }],
        columns: [c("ref", "Ref"), c("client", "Client"), c("title", "Title"), c("status", "Status"), c("version", "Version", "int"), c("value", "Value", "money"), c("valid", "Valid until", "date")], rows,
      };
    },
  },
  {
    id: "pipeline", group: "Events", label: "Event pipeline", needs: "events.read", about: "Events that fall in the period, by status and type.",
    run: (db, f) => {
      const es = eventsIn(db, f);
      return {
        kpis: [{ label: "Events", value: es.length, kind: "int" }, { label: "Guests", value: sum(es, (e) => e.guests), kind: "int" }, { label: "Upcoming", value: es.filter((e) => e.startDate >= todayISO() && !["Cancelled", "Completed"].includes(e.status)).length, kind: "int" }, { label: "Cancelled", value: es.filter((e) => e.status === "Cancelled").length, kind: "int" }],
        charts: [{ title: "By status", kind: "count", data: EVENT_STATUSES.map((s) => ({ name: s, value: es.filter((e) => e.status === s).length })) }, { title: "By type", kind: "count", data: tally(es, (e) => name(db.eventTypes, e.typeId)) }],
        columns: [c("ref", "Ref"), c("title", "Event"), c("type", "Type"), c("client", "Client"), c("status", "Status"), c("start", "Start", "date"), c("city", "City"), c("guests", "Guests", "int")],
        rows: es.map((e) => ({ ref: e.ref, title: e.title, type: name(db.eventTypes, e.typeId), client: name(db.clients, e.clientId), status: e.status, start: e.startDate, city: e.city, guests: e.guests })),
      };
    },
  },
  {
    id: "profit", group: "Events", label: "Event profitability", needs: "finance.read", about: "Estimated is contract value less committed vendor cost and expenses. Actual is invoiced value less approved bills and expenses, once invoiced.",
    run: (db, f) => {
      const rows = estimate(db, eventsIn(db, f)).map(({ e, f: x, costs }) => ({ ref: e.ref, title: e.title, status: e.status, revenue: x.estimatedRevenue, costs, profit: x.estimatedProfit, margin: Math.round(x.estimatedMargin * 10) / 10, actual: x.invoiced ? x.actualResult : 0 }));
      const rev = sum(rows, (r) => r.revenue), profit = sum(rows, (r) => r.profit), loss = rows.filter((r) => r.profit < 0);
      return {
        kpis: [{ label: "Estimated profit", value: profit, kind: "money" }, { label: "Overall margin", value: pct(profit, rev), kind: "pct" }, { label: "Events at a loss", value: loss.length, kind: "int", tone: loss.length ? "danger" : undefined }],
        charts: [{ title: "Estimated profit by event", kind: "money", data: [...rows].sort((a, b) => b.profit - a.profit).slice(0, 12).map((r) => ({ name: r.ref.slice(-4), Profit: r.profit })), series: [{ key: "Profit", label: "Est. profit" }] }],
        columns: [c("ref", "Ref"), c("title", "Event"), c("status", "Status"), c("revenue", "Est. revenue", "money"), c("costs", "Cost", "money"), c("profit", "Est. profit", "money"), c("margin", "Margin", "pct"), c("actual", "Actual result", "money")], rows,
      };
    },
  },
  {
    id: "budget", group: "Events", label: "Budget against cost", needs: "finance.read", about: "Event budget against committed vendor cost plus recorded expenses.",
    run: (db, f) => {
      const rows = estimate(db, eventsIn(db, f)).map(({ e, costs }) => ({ ref: e.ref, title: e.title, budget: e.budget, actual: costs, variance: e.budget - costs, used: pct(costs, e.budget) }));
      const over = rows.filter((r) => r.variance < 0);
      return {
        kpis: [{ label: "Budget", value: sum(rows, (r) => r.budget), kind: "money" }, { label: "Committed and spent", value: sum(rows, (r) => r.actual), kind: "money" }, { label: "Events over budget", value: over.length, kind: "int", tone: over.length ? "danger" : undefined }],
        charts: [{ title: "Budget and cost by event", kind: "money", data: rows.slice(0, 12).map((r) => ({ name: r.ref.slice(-4), Budget: r.budget, Cost: r.actual })), series: [{ key: "Budget", label: "Budget", color: "var(--chart-muted)" }, { key: "Cost", label: "Committed and spent" }] }],
        columns: [c("ref", "Ref"), c("title", "Event"), c("budget", "Budget", "money"), c("actual", "Committed and spent", "money"), c("variance", "Left", "money"), c("used", "Used", "pct")], rows,
      };
    },
  },
  {
    id: "revenue", group: "Finance", label: "Revenue and collections", needs: "finance.read", about: "Table: totals to date for events held in the period. Chart: client money received in the period, less refunds.",
    run: (db, f) => {
      const rows = estimate(db, eventsIn(db, f)).map(({ e, f: x }) => ({ ref: e.ref, title: e.title, estimated: x.estimatedRevenue, invoiced: x.invoiced, received: x.received, outstanding: x.receivable }));
      const pays = cashIn(db, f).filter((p) => signed(p));
      return {
        kpis: [{ label: "Invoiced", value: sum(rows, (r) => r.invoiced), kind: "money" }, { label: "Received", value: sum(rows, (r) => r.received), kind: "money" }, { label: "Outstanding", value: sum(rows, (r) => r.outstanding), kind: "money" }],
        charts: [{ title: "Collected by month", kind: "money", data: [...new Set(pays.map((p) => month(p.date)))].sort().map((k) => ({ name: monthLabel(k), Collected: sum(pays.filter((p) => month(p.date) === k), signed) })), series: [{ key: "Collected", label: "Collected, less refunds" }] }, { title: "By payment method", kind: "share", money: true, data: tally(pays.filter((p) => p.category === "client"), (p) => p.method, (p) => p.amount) }],
        columns: [c("ref", "Ref"), c("title", "Event"), c("estimated", "Est. revenue", "money"), c("invoiced", "Invoiced", "money"), c("received", "Received", "money"), c("outstanding", "Outstanding", "money")], rows,
      };
    },
  },
  {
    id: "cashflow", group: "Finance", label: "Cash flow", needs: "finance.read", about: "Money actually received and paid in the period: client receipts, refunds, vendor payments and expenses marked paid.",
    run: (db, f) => {
      const d = within(f), ok = eventOk(db, f);
      const moves = [...cashIn(db, f).map((p) => ({ date: p.date, amount: p.direction === "in" ? p.amount : -p.amount })), ...db.expenses.filter((x) => x.status === "Paid" && d(x.date) && ok(x.eventId)).map((x) => ({ date: x.date, amount: -x.amount }))];
      let balance = 0;
      const rows = [...new Set(moves.map((m) => month(m.date)))].sort().map((k) => { const ms = moves.filter((m) => month(m.date) === k), i = sum(ms.filter((m) => m.amount > 0), (m) => m.amount), o = -sum(ms.filter((m) => m.amount < 0), (m) => m.amount); balance += i - o; return { month: monthLabel(k), in: i, out: o, net: i - o, balance }; });
      return {
        kpis: [{ label: "Money in", value: sum(rows, (r) => r.in), kind: "money" }, { label: "Money out", value: sum(rows, (r) => r.out), kind: "money" }, { label: "Net", value: balance, kind: "money", tone: balance < 0 ? "danger" : undefined }],
        charts: [{ title: "Money in and out", kind: "money", data: rows.map((r) => ({ name: r.month, In: r.in, Out: r.out })), series: [{ key: "In", label: "In" }, { key: "Out", label: "Out", color: "var(--amber)" }] }],
        columns: [c("month", "Month"), c("in", "In", "money"), c("out", "Out", "money"), c("net", "Net", "money"), c("balance", "Running total", "money")], rows,
      };
    },
  },
  {
    id: "receivables", group: "Finance", label: "Money owed to us", needs: "finance.read", about: "Issued invoices still unpaid, by invoice date. Proforma requests are left out. Age counts from the due date.",
    run: (db, f) => {
      const d = within(f), ok = eventOk(db, f);
      const rows = db.invoices.filter((i) => d(i.issueDate) && ok(i.eventId) && i.status === "Issued" && isTax(i.type) && invoiceBalance(db, i) > 0).map((i) => ({ ref: i.ref, client: name(db.clients, i.clientId), event: eventRef(db, i.eventId), due: i.dueDate, age: ageBucket(i.dueDate), balance: invoiceBalance(db, i), status: invoiceStatus(db, i) }));
      const late = rows.filter((r) => r.age !== AGE[0]);
      return {
        kpis: [{ label: "Owed to us", value: sum(rows, (r) => r.balance), kind: "money", hint: `${rows.length} invoices` }, { label: "Overdue", value: sum(late, (r) => r.balance), kind: "money", tone: late.length ? "danger" : undefined, hint: `${late.length} invoices` }],
        charts: [{ title: "By age", kind: "money", data: AGE.map((a) => ({ name: a, Balance: sum(rows.filter((r) => r.age === a), (r) => r.balance) })), series: [{ key: "Balance", label: "Unpaid" }] }],
        columns: [c("ref", "Invoice"), c("client", "Client"), c("event", "Event"), c("due", "Due", "date"), c("age", "Age"), c("balance", "Balance", "money"), c("status", "Status")], rows,
      };
    },
  },
  {
    id: "payables", group: "Finance", label: "Money we owe", needs: "finance.read", about: "Approved vendor bills less payments matched to them, by bill date.",
    run: (db, f) => {
      const d = within(f), ok = eventOk(db, f);
      const rows = db.bills.filter((b) => d(b.date) && ok(b.eventId) && b.status === "Approved" && b.amount > billPaid(db, b.id)).map((b) => ({ bill: b.vendorBillNo, vendor: name(db.vendors, b.vendorId), event: eventRef(db, b.eventId), due: b.dueDate, age: ageBucket(b.dueDate), balance: b.amount - billPaid(db, b.id) }));
      const late = rows.filter((r) => r.age !== AGE[0]);
      return {
        kpis: [{ label: "We owe", value: sum(rows, (r) => r.balance), kind: "money", hint: `${rows.length} bills` }, { label: "Overdue", value: sum(late, (r) => r.balance), kind: "money", tone: late.length ? "danger" : undefined, hint: `${late.length} bills` }],
        charts: [{ title: "By age", kind: "money", data: AGE.map((a) => ({ name: a, Balance: sum(rows.filter((r) => r.age === a), (r) => r.balance) })), series: [{ key: "Balance", label: "Unpaid" }] }],
        columns: [c("bill", "Bill"), c("vendor", "Vendor"), c("event", "Event"), c("due", "Due", "date"), c("age", "Age"), c("balance", "Balance", "money")], rows,
      };
    },
  },
  {
    id: "expenses", group: "Finance", label: "Expenses", needs: "finance.read", about: "Recorded expenses by date, petty cash included. Rejected expenses are left out.",
    run: (db, f) => {
      const d = within(f), ok = eventOk(db, f), xs = db.expenses.filter((x) => x.status !== "Rejected" && d(x.date) && ok(x.eventId));
      return {
        kpis: [{ label: "Expenses", value: sum(xs, (x) => x.amount), kind: "money", hint: `${xs.length} entries` }, { label: "Petty cash", value: sum(xs.filter((x) => x.pettyCash), (x) => x.amount), kind: "money" }, { label: "Waiting for approval", value: sum(xs.filter((x) => x.status === "Pending"), (x) => x.amount), kind: "money" }],
        charts: [{ title: "By category", kind: "share", money: true, data: tally(xs, (x) => x.category, (x) => x.amount) }],
        columns: [c("date", "Date", "date"), c("category", "Category"), c("payee", "Payee"), c("event", "Event"), c("status", "Status"), c("amount", "Amount", "money")],
        rows: xs.map((x) => ({ date: x.date, category: x.category, payee: x.payee, event: eventRef(db, x.eventId), status: x.status, amount: x.amount })),
      };
    },
  },
  {
    id: "gst", group: "Finance", label: "GST on sales", needs: "finance.read", about: "Tax charged on issued invoices, less credit notes, by month. A working summary for your accountant, not a filed return. Vendor bills don't record GST, so input credit isn't shown.",
    run: (db, f) => {
      const d = within(f), ok = eventOk(db, f);
      const list = db.invoices.filter((i) => i.status === "Issued" && i.type !== "Proforma" && d(i.issueDate) && ok(i.eventId)).map((i) => ({ i, k: i.type === "Credit Note" ? -1 : 1 }));
      const rows = [...new Set(list.map((x) => month(x.i.issueDate)))].sort().map((k) => { const xs = list.filter((x) => month(x.i.issueDate) === k); const of = (g: (i: (typeof xs)[number]["i"]) => number) => sum(xs, (x) => x.k * Math.abs(g(x.i))); return { month: monthLabel(k), invoices: xs.filter((x) => x.k > 0).length, credits: xs.filter((x) => x.k < 0).length, taxable: of((i) => i.subtotal), tax: of((i) => i.tax), total: of((i) => i.total) }; });
      return {
        kpis: [{ label: "Taxable value", value: sum(rows, (r) => r.taxable), kind: "money" }, { label: "GST charged", value: sum(rows, (r) => r.tax), kind: "money" }, { label: "Invoice total", value: sum(rows, (r) => r.total), kind: "money" }],
        charts: [{ title: "GST charged by month", kind: "money", data: rows.map((r) => ({ name: r.month, GST: r.tax })), series: [{ key: "GST", label: "GST charged" }] }],
        columns: [c("month", "Month"), c("invoices", "Invoices", "int"), c("credits", "Credit notes", "int"), c("taxable", "Taxable value", "money"), c("tax", "GST", "money"), c("total", "Total", "money")], rows,
      };
    },
  },
  {
    id: "vendor-spend", group: "Vendors", label: "Vendor spend", needs: "finance.read", about: "For events in the period. Committed counts agreements from Confirmed onwards, billed counts approved bills.",
    run: (db, f) => {
      const ids = new Set(eventsIn(db, f).map((e) => e.id));
      const rows = db.vendors.map((v) => { const as = db.assignments.filter((a) => a.vendorId === v.id && ids.has(a.eventId) && COMMITTED_STATUSES.includes(a.status)), bs = db.bills.filter((b) => b.vendorId === v.id && ids.has(b.eventId) && b.status === "Approved"); return { vendor: v.name, category: name(db.settings.vendorCategories, v.categoryId), events: new Set(as.map((a) => a.eventId)).size, committed: sum(as, assignmentTotal), billed: sum(bs, (b) => b.amount), paid: sum(db.payments.filter((p) => p.category === "vendor" && p.partyId === v.id && ids.has(p.eventId)), (p) => p.amount), owed: sum(bs, (b) => Math.max(0, b.amount - billPaid(db, b.id))) }; }).filter((r) => r.committed || r.billed || r.paid).sort((a, b) => b.committed - a.committed);
      return {
        kpis: [{ label: "Committed", value: sum(rows, (r) => r.committed), kind: "money" }, { label: "Billed", value: sum(rows, (r) => r.billed), kind: "money" }, { label: "Paid", value: sum(rows, (r) => r.paid), kind: "money" }, { label: "Vendors used", value: rows.length, kind: "int" }],
        charts: [{ title: "Committed and paid, largest vendors", kind: "money", data: rows.slice(0, 8).map((r) => ({ name: r.vendor.split(" ")[0], Committed: r.committed, Paid: r.paid })), series: [{ key: "Committed", label: "Committed" }, { key: "Paid", label: "Paid", color: "var(--amber)" }] }, { title: "Committed by category", kind: "share", money: true, data: tally(rows, (r) => r.category || "Other", (r) => r.committed) }],
        columns: [c("vendor", "Vendor"), c("category", "Category"), c("events", "Events", "int"), c("committed", "Committed", "money"), c("billed", "Billed", "money"), c("paid", "Paid", "money"), c("owed", "We owe", "money")], rows,
      };
    },
  },
  {
    id: "vendor-perf", group: "Vendors", label: "Vendor performance", needs: "vendors.read", about: "Average internal rating to date. Agreements and negotiated saving cover events in the period.",
    run: (db, f) => {
      const ids = new Set(eventsIn(db, f).map((e) => e.id));
      const rows = db.vendors.map((v) => { const as = db.assignments.filter((a) => a.vendorId === v.id && ids.has(a.eventId) && !["Draft", "Cancelled"].includes(a.status)); const q = sum(as, (a) => agreementQuotedTotal(a.lines)); return { vendor: v.name, rating: avg(v.feedback.map((x) => x.rating)), reviews: v.feedback.length, agreements: as.length, completed: pct(as.filter((a) => a.status === "Completed").length, as.length), saving: pct(q - sum(as, assignmentTotal), q) }; });
      const rated = rows.filter((r) => r.reviews).sort((a, b) => b.rating - a.rating);
      return {
        kpis: [{ label: "Average rating", value: avg(rated.map((r) => r.rating)), kind: "decimal", hint: "Out of 5" }, { label: "Rated below 3", value: rated.filter((r) => r.rating < 3).length, kind: "int" }, { label: "Not rated yet", value: rows.length - rated.length, kind: "int" }],
        charts: [{ title: "Average rating out of 5", kind: "count", unit: "Rating", data: rated.map((r) => ({ name: r.vendor, value: r.rating })) }],
        columns: [c("vendor", "Vendor"), c("rating", "Rating", "decimal"), c("reviews", "Reviews", "int"), c("agreements", "Agreements", "int"), c("completed", "Completed", "pct"), c("saving", "Negotiated saving", "pct")], rows,
      };
    },
  },
  {
    id: "inventory", group: "Stock and rentals", label: "Stock use", needs: "events.read", about: "Most units held by one event or rental in the period, against usable stock.",
    run: (db, f) => {
      const d = (from: string, to: string) => (!f.from || to >= f.from) && (!f.to || from <= f.to), ok = eventOk(db, f), all = !f.typeId && !f.eventId;
      const rows = db.inventory.map((i) => { const as = db.allocations.filter((a) => a.itemId === i.id && ok(a.eventId) && d(a.from, a.to)), bs = all ? db.rentalBookings.filter((b) => ["Confirmed", "Out", "Returned"].includes(b.status) && d(b.from, b.to) && bookedQty(b, i.id)) : []; const usable = usableStock(i), peak = Math.max(0, ...as.map((a) => (a.returned ? a.dispatched : held(a))), ...bs.map((b) => bookedQty(b, i.id))); return { item: i.name, category: i.category, usable, peak, uses: as.length + bs.length, use: pct(peak, usable), lost: sum(as, (a) => a.damaged + a.missing) }; }).sort((a, b) => b.use - a.use);
      return {
        kpis: [{ label: "Items", value: rows.length, kind: "int" }, { label: "Not used", value: rows.filter((r) => !r.uses).length, kind: "int" }, { label: "Damaged or missing", value: sum(rows, (r) => r.lost), kind: "int", tone: sum(rows, (r) => r.lost) ? "warning" : undefined }],
        charts: [{ title: "Peak use, % of usable stock", kind: "count", unit: "Peak use %", data: rows.filter((r) => r.use).map((r) => ({ name: r.item, value: r.use })) }],
        columns: [c("item", "Item"), c("category", "Category"), c("usable", "Usable", "int"), c("peak", "Peak held", "int"), c("uses", "Times used", "int"), c("use", "Peak use", "pct"), c("lost", "Damaged or missing", "int")], rows,
      };
    },
  },
  {
    id: "rentals", group: "Stock and rentals", label: "Rental store", needs: "finance.read", about: "Store bookings by start date. Value is before tax and transport, and counts confirmed, sent out and returned bookings.",
    run: (db, f) => {
      const d = within(f), bs = db.rentalBookings.filter((b) => d(b.from)), firm = bs.filter((b) => ["Confirmed", "Out", "Returned"].includes(b.status));
      const perItem = tally(firm.flatMap((b) => b.lines.map((l) => ({ n: l.name, v: l.qty * l.rate * rentalDays(b.from, b.to) }))), (x) => x.n, (x) => x.v).slice(0, 8);
      const decided = bs.filter((b) => b.status !== "New");
      return {
        kpis: [{ label: "Rental value", value: sum(firm, bookingTotal), kind: "money" }, { label: "Bookings", value: firm.length, kind: "int" }, { label: "Waiting for a reply", value: bs.length - decided.length, kind: "int", tone: bs.length > decided.length ? "warning" : undefined }, { label: "Accepted", value: pct(firm.length, decided.length), kind: "pct", hint: "Of requests answered" }],
        charts: [{ title: "Value by item", kind: "money", data: perItem.map((x) => ({ name: x.name.split(" ").slice(0, 2).join(" "), Value: x.value })), series: [{ key: "Value", label: "Rental value" }] }, { title: "Bookings by status", kind: "count", data: tally(bs, (b) => b.status) }],
        columns: [c("ref", "Ref"), c("company", "Company"), c("from", "From", "date"), c("to", "To", "date"), c("items", "Items", "int"), c("value", "Value", "money"), c("status", "Status")],
        rows: bs.map((b) => ({ ref: b.ref, company: b.company, from: b.from, to: b.to, items: b.lines.length, value: bookingTotal(b), status: b.status })),
      };
    },
  },
  {
    id: "tasks", group: "Team", label: "Task completion", about: "Tasks by due date (or the date added when there is none). Cancelled and archived tasks are left out.",
    run: (db, f) => {
      const d = within(f), ok = eventOk(db, f), ts = db.tasks.filter((t) => d(t.due ?? t.createdAt) && ok(t.eventId) && !["Cancelled", "Archived"].includes(t.status));
      const rows = db.users.map((u) => { const m = ts.filter((t) => t.assigneeId === u.id), done = m.filter((t) => t.status === "Completed").length; return { person: u.name, department: name(db.departments, u.departmentId), total: m.length, done, overdue: m.filter(isOverdue).length, rate: pct(done, m.length) }; }).filter((r) => r.total);
      const done = ts.filter((t) => t.status === "Completed").length, late = ts.filter(isOverdue).length;
      return {
        kpis: [{ label: "Tasks", value: ts.length, kind: "int" }, { label: "Completed", value: pct(done, ts.length), kind: "pct" }, { label: "Overdue", value: late, kind: "int", tone: late ? "danger" : undefined }],
        charts: [{ title: "Where tasks stand", kind: "count", data: ["Overdue", "Critical", "Due today", "Due soon", "Upcoming", "No deadline", "Completed"].map((b) => ({ name: b, value: ts.filter((t) => funnelBucket(t) === b).length })) }],
        columns: [c("person", "Person"), c("department", "Department"), c("total", "Tasks", "int"), c("done", "Completed", "int"), c("overdue", "Overdue", "int"), c("rate", "Completion", "pct")], rows,
      };
    },
  },
  {
    id: "attendance", group: "Team", label: "Attendance", needs: "attendance.manage", about: "Recorded days in the period. Hours count only days with both a check-in and a check-out.",
    run: (db, f) => {
      const d = within(f), rs = db.attendance.filter((a) => d(a.date));
      const hours = (a: (typeof rs)[number]) => (a.checkIn && a.checkOut ? Math.max(0, (Date.parse(a.checkOut.at) - Date.parse(a.checkIn.at)) / 3_600_000) : 0);
      const rows = db.users.map((u) => { const m = rs.filter((a) => a.userId === u.id), h = m.map(hours).filter(Boolean), n = (s: string) => m.filter((a) => a.status === s).length; return { person: u.name, days: m.length - n("Absent") - n("Leave"), late: n("Late"), half: n("Half day"), leave: n("Leave"), absent: n("Absent"), site: n("On site"), hours: avg(h) }; }).filter((r) => r.days || r.leave || r.absent);
      return {
        kpis: [{ label: "Days worked", value: sum(rows, (r) => r.days), kind: "int" }, { label: "Average hours a day", value: avg(rs.map(hours).filter(Boolean)), kind: "decimal" }, { label: "Late arrivals", value: sum(rows, (r) => r.late), kind: "int" }, { label: "Absent days", value: sum(rows, (r) => r.absent), kind: "int" }],
        charts: [{ title: "Days by status", kind: "count", unit: "Days", data: tally(rs, (a) => a.status) }],
        columns: [c("person", "Person"), c("days", "Days worked", "int"), c("late", "Late", "int"), c("half", "Half days", "int"), c("site", "On site", "int"), c("leave", "Leave", "int"), c("absent", "Absent", "int"), c("hours", "Avg hours", "decimal")], rows,
      };
    },
  },
  {
    id: "incentives", group: "Team", label: "Incentives", needs: "incentives.manage", about: "Incentives by the date they were earned.",
    run: (db, f) => {
      const d = within(f), ok = eventOk(db, f), xs = db.incentives.filter((x) => d(x.createdAt) && ok(x.eventId) && x.status !== "Rejected");
      const by = (s: string, list = xs) => sum(list.filter((x) => x.status === s), (x) => x.amount);
      const rows = db.users.map((u) => { const m = xs.filter((x) => x.userId === u.id); return { person: u.name, bookings: m.length, value: sum(m, (x) => x.bookingValue), pending: by("Pending", m), approved: by("Approved", m), paid: by("Paid", m), total: sum(m, (x) => x.amount) }; }).filter((r) => r.bookings);
      return {
        kpis: [{ label: "Earned", value: sum(xs, (x) => x.amount), kind: "money" }, { label: "Paid", value: by("Paid"), kind: "money" }, { label: "Still to pay", value: by("Pending") + by("Approved"), kind: "money" }],
        charts: [{ title: "Earned by person", kind: "money", data: rows.map((r) => ({ name: r.person.split(" ")[0], Earned: r.total })), series: [{ key: "Earned", label: "Earned" }] }],
        columns: [c("person", "Person"), c("bookings", "Bookings", "int"), c("value", "Booking value", "money"), c("pending", "Pending", "money"), c("approved", "Approved", "money"), c("paid", "Paid", "money"), c("total", "Total", "money")], rows,
      };
    },
  },
  {
    id: "clients", group: "Clients", label: "Client value", needs: "finance.read", about: "Clients with events in the period, by estimated revenue. Repeat means more than one event with us, ever.",
    run: (db, f) => {
      const fin = estimate(db, eventsIn(db, f));
      const rows = db.clients.map((k) => { const m = fin.filter((r) => r.e.clientId === k.id); return { client: k.name, events: m.length, revenue: sum(m, (r) => r.f.estimatedRevenue), received: sum(m, (r) => r.f.received), owed: sum(m, (r) => r.f.receivable), repeat: db.events.filter((e) => e.clientId === k.id && e.status !== "Cancelled").length > 1 ? "Yes" : "No" }; }).filter((r) => r.events).sort((a, b) => b.revenue - a.revenue);
      return {
        kpis: [{ label: "Active clients", value: rows.length, kind: "int" }, { label: "Repeat clients", value: pct(rows.filter((r) => r.repeat === "Yes").length, rows.length), kind: "pct" }, { label: "Largest client", value: pct(rows[0]?.revenue ?? 0, sum(rows, (r) => r.revenue)), kind: "pct", hint: rows[0] ? `${rows[0].client}, share of revenue` : undefined }],
        charts: [{ title: "Revenue, largest clients", kind: "money", data: rows.slice(0, 8).map((r) => ({ name: r.client.split(" ")[0], Revenue: r.revenue })), series: [{ key: "Revenue", label: "Est. revenue" }] }],
        columns: [c("client", "Client"), c("events", "Events", "int"), c("revenue", "Est. revenue", "money"), c("received", "Received", "money"), c("owed", "Owes us", "money"), c("repeat", "Repeat")], rows,
      };
    },
  },
  {
    id: "feedback", group: "Clients", label: "Client feedback", needs: "events.read", about: "Answers received in the period. Recommendation score is the share of 9s and 10s minus the share of 0 to 6, from -100 to 100.",
    run: (db, f) => {
      const d = within(f), ok = eventOk(db, f), rs = db.feedback.flatMap((x) => (x.response && d(x.response.at) && ok(x.eventId) ? [{ e: db.events.find((e) => e.id === x.eventId), r: x.response }] : []));
      const sent = db.feedback.filter((x) => d(x.createdAt) && ok(x.eventId));
      const aspects = [...new Set(rs.flatMap((x) => Object.keys(x.r.ratings)))].map((a) => ({ name: a[0].toUpperCase() + a.slice(1), value: avg(rs.map((x) => x.r.ratings[a]).filter(Boolean)) }));
      return {
        kpis: [{ label: "Average rating", value: avg(rs.map((x) => x.r.overall)), kind: "decimal", hint: "Out of 5" }, { label: "Recommendation score", value: netPromoter(rs.map((x) => x.r.nps)), kind: "int" }, { label: "Answers", value: rs.length, kind: "int" }, { label: "Response rate", value: pct(sent.filter((x) => x.response).length, sent.length), kind: "pct" }],
        charts: [{ title: "Average by topic, out of 5", kind: "count", unit: "Rating", data: aspects }, { title: "Overall ratings", kind: "count", unit: "Answers", data: [5, 4, 3, 2, 1].map((n) => ({ name: `${n} of 5`, value: rs.filter((x) => x.r.overall === n).length })) }],
        columns: [c("event", "Event"), c("by", "From"), c("overall", "Rating", "int"), c("nps", "Recommend", "int"), c("liked", "Liked"), c("improve", "To improve"), c("at", "Received", "date")],
        rows: rs.map(({ e, r }) => ({ event: e?.title ?? "", by: r.name, overall: r.overall, nps: r.nps, liked: r.liked, improve: r.improve, at: r.at.slice(0, 10) })),
      };
    },
  },
  {
    id: "meetings", group: "Clients", label: "Meetings", needs: "clients.read", about: "Meetings by date. Actions are those agreed in the minutes.",
    run: (db, f) => {
      const d = within(f), ok = eventOk(db, f), ms = db.meetings.filter((m) => d(m.date) && ok(m.eventId));
      const doneTasks = new Set(db.tasks.filter((t) => t.status === "Completed").map((t) => t.id));
      const rows = ms.map((m) => ({ date: m.date, title: m.title, party: name(db.clients, m.clientId) || name(db.leads, m.leadId) || "Internal", mode: m.mode, status: m.status, minutes: m.record ? "Yes" : "No", actions: m.record?.actions.length ?? 0, done: m.record?.actions.filter((a) => a.taskId && doneTasks.has(a.taskId)).length ?? 0 }));
      const held_ = rows.filter((r) => r.status === "Completed");
      return {
        kpis: [{ label: "Meetings held", value: held_.length, kind: "int" }, { label: "With minutes", value: pct(held_.filter((r) => r.minutes === "Yes").length, held_.length), kind: "pct" }, { label: "Actions completed", value: pct(sum(rows, (r) => r.done), sum(rows, (r) => r.actions)), kind: "pct" }, { label: "No shows", value: rows.filter((r) => r.status === "No show").length, kind: "int" }],
        charts: [{ title: "By status", kind: "count", data: tally(rows, (r) => r.status) }, { title: "How they were held", kind: "count", data: tally(rows, (r) => r.mode) }],
        columns: [c("date", "Date", "date"), c("title", "Meeting"), c("party", "With"), c("mode", "Held"), c("status", "Status"), c("minutes", "Minutes"), c("actions", "Actions", "int"), c("done", "Done", "int")], rows,
      };
    },
  },
];
