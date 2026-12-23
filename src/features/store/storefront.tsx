"use client";
import * as React from "react";
import "@fontsource-variable/bricolage-grotesque/wght.css";
import { addDays, parseISO } from "date-fns";
import { ArrowLeft, Minus, Phone, Plus, Search, Trash2 } from "lucide-react";
import { appOrigin, encodePayload, storeBookingSchema, type StoreBookingPayload, type StoreItem, type StoreSharePayload } from "@/lib/share";
import { freeInPeriod, rentalDays, rentalTotal } from "@/lib/calculations/rentals";
import { fmtDate, fmtDateTime, money, toISODate } from "@/lib/formatting";
import { receiveBooking } from "@/services/rentals";
import { SendBack } from "@/components/public/public-shell";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { ItemPicture } from "./item-art";
import "./storefront.css";

type Basket = Record<string, number>;
const EMPTY = { company: "", phone: "", contactName: "", email: "", deliveryAddress: "", note: "" };

/** The public rental store. `live` means this device holds the workspace, so a request is recorded directly. */
export function Storefront({ data, live }: { data: StoreSharePayload; live: boolean }) {
  const { store: s, company } = data;
  const accent = /^#[0-9a-fA-F]{6}$/.test(s.accent) ? s.accent : "#0f5c4d";
  const earliest = toISODate(addDays(new Date(), s.minNoticeDays));
  const [from, setFrom] = React.useState(earliest);
  const [to, setTo] = React.useState(earliest);
  const [cat, setCat] = React.useState("");
  const [q, setQ] = React.useState("");
  const [basket, setBasket] = React.useState<Basket>({});
  const [view, setView] = React.useState<"browse" | "request" | "done">("browse");
  const [f, setF] = React.useState(EMPTY);
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<{ applied: boolean; url: string; ref: string } | null>(null);
  const requestId = React.useRef("");

  const go = (v: typeof view) => { setView(v); window.scrollTo({ top: 0 }); };
  const days = rentalDays(from, to);
  const dateErr = from < earliest ? `The earliest start is ${fmtDate(earliest)}.` : to < from ? "The return date is before the start date." : days > s.maxDays ? `Hire is up to ${s.maxDays} days. Call for longer.` : "";
  const free = (i: StoreItem) => (s.showAvailability && i.stock !== undefined ? freeInPeriod(i.stock, i.busy ?? [], from, to) : null);
  const setQty = (i: StoreItem, n: number) => setBasket((b) => {
    const next = { ...b }; const max = free(i) ?? 100_000;
    const v = Math.max(0, Math.min(max, Math.floor(n) || 0));
    if (v) next[i.id] = v; else delete next[i.id];
    return next;
  });
  const changeFrom = (v: string) => { if (!v) return; setFrom(v); if (to < v) setTo(v); };

  const categories = [...new Set(data.items.map((i) => i.category))].sort();
  const needle = q.trim().toLowerCase();
  const shown = data.items.filter((i) => (!cat || i.category === cat) && (!needle || `${i.name} ${i.category} ${i.description}`.toLowerCase().includes(needle)));
  const picked = data.items.filter((i) => basket[i.id]);
  const lines = picked.map((i) => ({ item: i, qty: basket[i.id], rate: i.rate ?? 0 }));
  const short = lines.filter((l) => { const n = free(l.item); return n !== null && l.qty > n; });
  const total = rentalTotal(lines, from, to);

  const submit = async () => {
    if (busy) return;
    requestId.current ||= crypto.randomUUID();
    const req: StoreBookingPayload = { t: "store-booking", v: 1, token: data.token, requestId: requestId.current, lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty })), from, to, ...f, at: new Date().toISOString() };
    const parsed = storeBookingSchema.safeParse(req);
    const e: Record<string, string> = {};
    if (!parsed.success) for (const i of parsed.error.issues) e[String(i.path[0])] ??= i.message;
    if (dateErr) e.form = dateErr;
    else if (short.length) e.form = "Some quantities are more than we have free on these dates. Lower them to continue.";
    setErrs(e);
    if (Object.keys(e).length || !parsed.success) return;
    setBusy(true);
    if (live) {
      const r = receiveBooking(parsed.data, "store");
      setBusy(false);
      if (!r.ok) { setErrs({ form: r.error }); return; }
      setDone({ applied: true, url: "", ref: r.data.ref });
    } else {
      setDone({ applied: false, url: `${appOrigin()}/responses#r=${await encodePayload(parsed.data)}`, ref: "" });
      setBusy(false);
    }
    go("done");
  };
  const field = (k: keyof typeof EMPTY) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setF((x) => ({ ...x, [k]: e.target.value })); setErrs((x) => ({ ...x, [k]: "" })); } });

  const dates = (
    <div className="grid grid-cols-2 gap-3 sm:max-w-md">
      <Field label="Start date"><Input type="date" className="h-12 text-base" min={earliest} value={from} onChange={(e) => changeFrom(e.target.value)} /></Field>
      <Field label="Return date"><Input type="date" className="h-12 text-base" min={from} max={toISODate(addDays(parseISO(from), s.maxDays - 1))} value={to} onChange={(e) => e.target.value && setTo(e.target.value)} /></Field>
      {dateErr && <p role="alert" className="col-span-2 text-sm font-medium text-danger">{dateErr}</p>}
    </div>
  );

  return (
    <div className="stock-store" style={{ ["--store" as string]: accent }}>
      {view === "browse" && (<>
        <header className="stock-front">
          <div className="mx-auto max-w-6xl px-4 pb-8 pt-5 sm:px-6">
            <div className="flex items-center justify-between gap-3 text-sm font-semibold"><span className="min-w-0 truncate">{company.name}</span>{company.phone && <a href={`tel:${company.phone.replace(/[^\d+]/g, "")}`} className="flex shrink-0 items-center gap-2 rounded-md px-2 py-2 hover:bg-white/10"><Phone className="h-4 w-4" />{company.phone}</a>}</div>
            <h1 className={cn("stock-display", "mt-8 sm:mt-12")}>{s.title}</h1>
            {s.tagline && <p className="mt-4 max-w-xl text-lg leading-snug text-white/90">{s.tagline}</p>}
          </div>
        </header>
        <section className="border-b border-line bg-surface" aria-label="Hire dates"><div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
          {dates}
          <p className="mt-2 text-sm text-muted">{s.showAvailability ? `Stock shown is what's free for all ${days > 1 ? `${days} days` : "of that day"}.` : "We confirm availability by phone after you send a request."}</p>
        </div></section>
        <div className="sticky top-0 z-20 border-b border-line bg-canvas"><div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-2.5 sm:px-6 md:flex-row md:items-center">
          <div className="relative md:order-2 md:ml-auto md:w-64 md:shrink-0"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><Input type="search" aria-label="Search the store" placeholder="Search the store" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 pl-9 text-base" /></div>
          <div className="scroll-thin -mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:px-0" role="group" aria-label="Category">{["", ...categories].map((c) => (
            <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)} className={cn("h-11 shrink-0 rounded-md px-3.5 text-[15px] font-medium", cat === c ? "bg-ink text-white" : "hover:bg-subtle-hover")}>{c || "Everything"}</button>))}</div>
        </div></div>

        <main className={cn("mx-auto max-w-6xl px-2 pt-8 sm:px-6", picked.length ? "pb-32" : "pb-12")}>
          {shown.length === 0 && <div className="px-2 py-16 text-center"><p className="text-lg font-semibold">Nothing on the shelves matches</p><Button variant="outline" className="mt-3" onClick={() => { setQ(""); setCat(""); }}>Show everything</Button></div>}
          <div className="stock-room mb-12">{categories.map((c) => ({ c, n: shown.filter((i) => i.category === c).length })).filter((x) => x.n).map(({ c, n }) => (
            <section key={c} className="stock-bay" data-n={Math.min(4, n)} aria-label={c}>
              <h2 className={cn("stock-display", "col-span-full mb-3 truncate px-2 pb-1 text-xl font-bold sm:text-3xl")}>{c}</h2>
              <ul className="stock-shelf">{shown.filter((i) => i.category === c).map((i) => <ShelfItem key={i.id} item={i} free={free(i)} qty={basket[i.id] ?? 0} onQty={(v) => setQty(i, v)} />)}</ul>
            </section>))}</div>
          {s.terms && <p className="max-w-2xl px-2 text-sm text-muted">{s.terms}</p>}
          <p className="mt-3 px-2 text-xs text-muted">{live ? "Live stock." : `Stock as of ${fmtDateTime(data.asOf)}.`}</p>
        </main>
        {picked.length > 0 && (
          <div className="fixed inset-x-0 bottom-0 z-30 bg-ink text-white" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}><div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <p className="min-w-0 text-sm" aria-live="polite"><span className="block font-semibold">{picked.length} item{picked.length > 1 ? "s" : ""} for {days} day{days > 1 ? "s" : ""}</span>{s.showPrices && <span className="tabular-nums text-white/80">{money(total)} before tax</span>}</p>
            <Button className="h-12 shrink-0 !bg-[#f3c14b] px-5 text-base !text-[#1b1606] hover:!bg-[#ffd369]" onClick={() => go("request")}>Review request</Button>
          </div></div>)}
      </>)}

      {view === "request" && (
        <main className="mx-auto max-w-5xl px-4 pb-16 pt-5 sm:px-6">
          <button type="button" onClick={() => go("browse")} className="flex items-center gap-2 rounded-md py-2 text-sm font-medium"><ArrowLeft className="h-4 w-4" />Back to the shelves</button>
          <h1 className={cn("stock-display", "mt-4 text-4xl font-bold sm:text-5xl")}>Request a booking</h1>
          <p className="mt-3 max-w-xl text-muted">Nothing is charged now. {company.name} calls you to confirm stock, delivery and payment.</p>
          <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1fr_24rem]">
            <section aria-label="Your items">
              {dates}
              <ul className="mt-5 divide-y divide-line border-y border-line">{lines.map(({ item: i, qty, rate }) => { const n = free(i); const over = n !== null && qty > n; return (
                <li key={i.id} className="flex items-center gap-3 py-3">
                  <ItemPicture item={i} className="h-14 w-16 shrink-0" />
                  <div className="min-w-0 flex-1"><p className="font-semibold leading-tight">{i.name}</p>{s.showPrices && <p className="mt-0.5 text-sm tabular-nums text-muted">{money(rate * qty * days)}</p>}
                    {over && <p className="mt-0.5 text-sm text-danger">Only {n} free. <button type="button" className="font-semibold underline" onClick={() => setQty(i, n)}>{n ? `Change to ${n}` : "Remove"}</button></p>}</div>
                  <Stepper name={i.name} qty={qty} max={n} onQty={(v) => setQty(i, v)} />
                  <Button variant="ghost" size="icon" className="max-sm:hidden" aria-label={`Remove ${i.name}`} onClick={() => setQty(i, 0)}><Trash2 className="h-4 w-4" /></Button>
                </li>); })}</ul>
              {lines.length === 0 && <p className="py-6 text-muted">Your request is empty. Go back to the shelves to add something.</p>}
              {s.showPrices && lines.length > 0 && <p className="mt-4 flex justify-between text-lg font-semibold"><span>{days} day{days > 1 ? "s" : ""}, before tax and transport</span><span className="tabular-nums">{money(total)}</span></p>}
            </section>
            <form noValidate className="space-y-4 rounded-md bg-surface p-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
              <Field label="Company name" required error={errs.company}><Input className="h-12 text-base" autoComplete="organization" maxLength={120} {...field("company")} /></Field>
              <Field label="Phone number" required error={errs.phone}><Input className="h-12 text-base" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} {...field("phone")} /></Field>
              <Field label="Your name" error={errs.contactName}><Input className="h-12 text-base" autoComplete="name" maxLength={80} {...field("contactName")} /></Field>
              <Field label="Email" error={errs.email}><Input className="h-12 text-base" type="email" autoComplete="email" maxLength={120} {...field("email")} /></Field>
              <Field label="Delivery address" error={errs.deliveryAddress}><Input className="h-12 text-base" autoComplete="street-address" maxLength={300} {...field("deliveryAddress")} /></Field>
              <Field label="Anything we should know?" error={errs.note}><Textarea className="text-base" maxLength={1000} {...field("note")} /></Field>
              {errs.form && <Alert tone="danger">{errs.form}</Alert>}
              <Button type="submit" className="h-12 w-full text-base" disabled={busy || lines.length === 0}>Request booking</Button>
              {s.terms && <p className="text-xs text-muted">{s.terms}</p>}
            </form>
          </div>
        </main>)}

      {view === "done" && done && (
        <main className="mx-auto max-w-xl px-4 py-10">
          <h1 className={cn("stock-display", "mb-6 text-4xl font-bold")}>{done.applied ? `Request ${done.ref} is in` : "Send your request"}</h1>
          <SendBack applied={done.applied} url={done.url} company={company.name} phone={company.phone} email={company.email} subject={`Rental request from ${f.company.trim()}, ${fmtDate(from)} to ${fmtDate(to)}`}
            thanks="Your booking request was received." detail={`${company.name} will call ${f.phone} to confirm.`} />
          <Button variant="outline" className="mt-5 h-11" onClick={() => { setBasket({}); setDone(null); requestId.current = ""; go("browse"); }}>Back to the store</Button>
        </main>)}
    </div>
  );
}

function ShelfItem({ item: i, free, qty, onQty }: { item: StoreItem; free: number | null; qty: number; onQty: (n: number) => void }) {
  const none = free === 0;
  const few = free !== null && !none && free <= Math.max(3, (i.stock ?? 0) * 0.15);
  return (
    <li className="stock-item">
      <div className={cn("stock-stand", none && "opacity-45")}><ItemPicture item={i} /></div>
      <div className="stock-board" aria-hidden />
      <div className="stock-label">
        <h3 className="text-[15px] font-semibold leading-tight">{i.name}</h3>
        {i.description && <p className="mt-1 line-clamp-3 text-[13px] leading-snug text-muted">{i.description}</p>}
        <div className="mt-auto pt-2.5">
          {i.rate !== undefined && <p className="tabular-nums"><span className="text-lg font-bold">{i.rate ? money(i.rate) : "On request"}</span>{i.rate > 0 && <span className="block text-xs text-muted sm:inline"> per {i.unit.replace(/s$/, "").replace(/^pc$/, "piece")} a day</span>}</p>}
          {free !== null && <p className={cn("mb-2.5 mt-1 text-sm font-semibold", none ? "text-danger" : few ? "text-warning" : "text-success")}>{none ? "Booked on these dates" : few ? `Only ${free} free` : `${free} free`}</p>}
          {free === null && <div className="h-2.5" />}
          {qty > 0 ? <Stepper name={i.name} qty={qty} max={free} onQty={onQty} wide /> : <Button className="h-11 w-full" variant={none ? "outline" : "primary"} disabled={none} aria-label={`Add ${i.name}`} onClick={() => onQty(1)}>Add</Button>}
        </div>
      </div>
    </li>
  );
}

function Stepper({ name, qty, max, onQty, wide }: { name: string; qty: number; max: number | null; onQty: (n: number) => void; wide?: boolean }) {
  const [text, setText] = React.useState(String(qty));
  React.useEffect(() => setText(String(qty)), [qty]);
  return (
    <div className={cn("flex h-11 shrink-0 items-stretch overflow-hidden rounded-md border border-line-strong bg-surface", wide ? "w-full" : "w-32")} role="group" aria-label={`Quantity of ${name}`}>
      <button type="button" aria-label={`One fewer ${name}`} className="w-10 shrink-0 hover:bg-subtle" onClick={() => onQty(qty - 1)}><Minus className="mx-auto h-4 w-4" /></button>
      <input aria-label={`${name} quantity`} inputMode="numeric" value={text} className="w-0 min-w-0 flex-1 bg-transparent text-center text-base font-semibold tabular-nums focus:bg-subtle focus-visible:!outline-none" onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 6); setText(v); if (Number(v) > 0) onQty(Number(v)); }} onBlur={() => { if (!Number(text)) onQty(0); else setText(String(qty)); }} />
      <button type="button" aria-label={`One more ${name}`} disabled={max !== null && qty >= max} className="w-10 shrink-0 hover:bg-subtle disabled:opacity-35" onClick={() => onQty(qty + 1)}><Plus className="mx-auto h-4 w-4" /></button>
    </div>
  );
}
