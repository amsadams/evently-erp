"use client";
import * as React from "react";
import Link from "next/link";
import { addDays, addMonths, addWeeks, differenceInCalendarDays, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { AlertTriangle, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { toISODate, todayISO } from "@/lib/formatting";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { KIND_META, type CalItem } from "./items";
import { cn } from "@/lib/utils";

export type CalView = "month" | "week" | "day" | "agenda" | "timeline";
const onDay = (i: CalItem, iso: string) => i.start <= iso && i.end >= iso;
const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
const isTimed = (i: CalItem) => !!i.time && i.start === i.end;

function Chip({ item, compact }: { item: CalItem; compact?: boolean }) {
  const m = KIND_META[item.kind];
  return (
    <Link href={item.href} title={`${m.label}: ${item.title}${item.sub ? " — " + item.sub : ""}`}
      className={cn("flex items-center gap-1 truncate rounded px-1 py-0.5 text-[11px] font-medium leading-tight hover:brightness-95", item.status === "Completed" && "opacity-60")}
      style={{ background: `color-mix(in srgb, ${m.color} 14%, transparent)`, color: m.color }}>
      {item.conflict && <AlertTriangle className="h-3 w-3 shrink-0 text-danger" aria-label="Conflict" />}
      <span className="truncate">{!compact && item.time ? item.time + " " : ""}{item.title}</span>
    </Link>
  );
}

/* ------------------------------------------------------------------ */
export function CalendarView({ items, initialView = "month", storageKey, onCreate, resources }: {
  items: CalItem[]; initialView?: CalView; storageKey?: string; onCreate?: (date: string, time?: string) => void;
  resources?: { label: string; key: (i: CalItem) => string | undefined };
}) {
  const [view, setViewState] = React.useState<CalView>(initialView);
  const [cursor, setCursor] = React.useState(() => new Date());
  const [picked, setPicked] = React.useState(todayISO());
  React.useEffect(() => { if (!storageKey) return; try { const v = localStorage.getItem(storageKey) as CalView | null; if (v) setViewState(v); } catch { /* ignore */ } }, [storageKey]);
  const setView = (v: CalView) => { setViewState(v); if (storageKey) try { localStorage.setItem(storageKey, v); } catch { /* ignore */ } };
  const today = todayISO();
  const step = (dir: 1 | -1) => setCursor((c) => (view === "month" ? addMonths(c, dir) : view === "week" ? addWeeks(c, dir) : addDays(c, dir * (view === "agenda" || view === "timeline" ? 14 : 1))));
  const title = view === "month" ? format(cursor, "MMMM yyyy") : view === "week" ? `${format(startOfWeek(cursor, { weekStartsOn: 1 }), "d MMM")} – ${format(endOfWeek(cursor, { weekStartsOn: 1 }), "d MMM yyyy")}`
    : view === "day" ? format(cursor, "EEE, d MMM yyyy") : `${format(cursor, "d MMM")} – ${format(addDays(cursor, 13), "d MMM yyyy")}`;
  const views: CalView[] = ["month", "week", "day", "agenda", ...(resources ? (["timeline"] as CalView[]) : [])];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="outline" size="icon" aria-label="Next" onClick={() => step(1)}><ChevronRight className="h-4 w-4" /></Button>
          <Button variant="outline" onClick={() => { setCursor(new Date()); setPicked(today); }}>Today</Button>
        </div>
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h2>
        <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-1" role="tablist" aria-label="Calendar view">
          {views.map((v) => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={cn("shrink-0 rounded-md px-2.5 py-1 text-xs font-medium capitalize", view === v ? "bg-primary text-primary-fg" : "text-muted hover:bg-subtle")}>{v}</button>
          ))}
        </div>
      </div>
      {view === "month" && <MonthView items={items} cursor={cursor} today={today} picked={picked} onPick={(d) => setPicked(d)} onOpenDay={(d) => { setCursor(parseISO(d)); setView("day"); }} onCreate={onCreate} />}
      {view === "week" && <TimeGrid items={items} days={eachDayOfInterval({ start: startOfWeek(cursor, { weekStartsOn: 1 }), end: endOfWeek(cursor, { weekStartsOn: 1 }) })} today={today} onCreate={onCreate} />}
      {view === "day" && <TimeGrid items={items} days={[cursor]} today={today} onCreate={onCreate} />}
      {view === "agenda" && <Agenda items={items} from={cursor} today={today} />}
      {view === "timeline" && resources && <Timeline items={items} from={cursor} today={today} resources={resources} />}
    </div>
  );
}

/* ---------------- Month with continuous multi-day bars ---------------- */
function MonthView({ items, cursor, today, picked, onPick, onOpenDay, onCreate }: { items: CalItem[]; cursor: Date; today: string; picked: string; onPick: (d: string) => void; onOpenDay: (d: string) => void; onCreate?: (d: string) => void }) {
  const weeks: Date[][] = [];
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }) });
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const multi = items.filter((i) => i.start !== i.end);
  const pickedItems = items.filter((i) => onDay(i, picked));
  const MAX_LANES = 3;
  return (
    <>
      <Card className="overflow-hidden">
        <div className="grid grid-cols-7 border-b border-line bg-canvas text-center text-[11px] font-medium text-muted">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-2">{d}</div>)}</div>
        {weeks.map((wk) => {
          const ws = toISODate(wk[0]), we = toISODate(wk[6]);
          const bars = multi.filter((i) => i.start <= we && i.end >= ws).sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end));
          const lanes: string[][] = [];
          const placed = bars.map((b) => {
            const s = b.start < ws ? 0 : differenceInCalendarDays(parseISO(b.start), wk[0]);
            const e = b.end > we ? 6 : differenceInCalendarDays(parseISO(b.end), wk[0]);
            let lane = lanes.findIndex((l) => l.every((cell, idx) => idx < s || idx > e || !cell));
            if (lane === -1) { lane = lanes.length; lanes.push(Array(7).fill("")); }
            for (let k = s; k <= e; k++) lanes[lane][k] = b.id;
            return { b, s, e, lane, contL: b.start < ws, contR: b.end > we };
          });
          const shownLanes = Math.min(lanes.length, MAX_LANES);
          return (
            <div key={ws} className="relative grid grid-cols-7 border-b border-line last:border-b-0">
              {wk.map((d, idx) => {
                const iso = toISODate(d);
                const singles = items.filter((i) => i.start === i.end && i.start === iso);
                const hidden = placed.filter((p) => p.lane >= MAX_LANES && p.s <= idx && p.e >= idx).length;
                return (
                  <div key={iso} onClick={() => onPick(iso)} className={cn("group min-h-[64px] cursor-pointer border-r border-line p-1 last:border-r-0 sm:min-h-[104px]", !isSameMonth(d, cursor) && "bg-canvas/60", picked === iso && "bg-primary-soft/40")}>
                    <div className="flex items-center justify-between">
                      <button onClick={(e) => { e.stopPropagation(); onOpenDay(iso); }} aria-label={`Open ${format(d, "d MMMM")}`} className={cn("flex h-6 w-6 items-center justify-center rounded-full text-xs", iso === today ? "bg-primary font-semibold text-primary-fg" : isSameMonth(d, cursor) ? "hover:bg-subtle" : "text-placeholder")}>{format(d, "d")}</button>
                      {onCreate && <button onClick={(e) => { e.stopPropagation(); onCreate(iso); }} aria-label={`Add on ${format(d, "d MMM")}`} className="hidden h-5 w-5 items-center justify-center rounded text-muted hover:bg-subtle group-hover:flex"><Plus className="h-3.5 w-3.5" /></button>}
                    </div>
                    <div style={{ height: shownLanes * 20 }} className="hidden sm:block" />
                    <div className="hidden space-y-0.5 sm:block">
                      {singles.slice(0, 3).map((i) => <Chip key={i.id} item={i} compact />)}
                      {(singles.length > 3 || hidden > 0) && <button onClick={(e) => { e.stopPropagation(); onOpenDay(iso); }} className="px-1 text-[11px] font-medium text-primary">+{Math.max(0, singles.length - 3) + hidden} more</button>}
                    </div>
                    {/* Phones: colour dots, details listed below the grid */}
                    <div className="mt-1 flex flex-wrap gap-0.5 sm:hidden">{items.filter((i) => onDay(i, iso)).slice(0, 6).map((i) => <span key={i.id} className="h-1.5 w-1.5 rounded-full" style={{ background: KIND_META[i.kind].color }} />)}</div>
                  </div>
                );
              })}
              {/* multi-day bars */}
              <div className="pointer-events-none absolute inset-x-0 top-[30px] hidden sm:block">
                {placed.filter((p) => p.lane < MAX_LANES).map(({ b, s, e, lane, contL, contR }) => (
                  <Link key={b.id + ws} href={b.href} title={`${b.title}${b.sub ? " — " + b.sub : ""} (${b.start} → ${b.end})`}
                    className={cn("pointer-events-auto absolute flex h-[18px] items-center gap-1 truncate px-1.5 text-[11px] font-medium text-white hover:brightness-110", contL ? "rounded-l-none" : "rounded-l", contR ? "rounded-r-none" : "rounded-r")}
                    style={{ left: `calc(${(s / 7) * 100}% + 2px)`, width: `calc(${((e - s + 1) / 7) * 100}% - 4px)`, top: lane * 20, background: KIND_META[b.kind].color }}>
                    {b.conflict && <AlertTriangle className="h-3 w-3 shrink-0" />}{contL && "← "}{b.title}
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </Card>
      <Card className="mt-3 p-3 sm:hidden">
        <div className="mb-2 flex items-center justify-between"><p className="text-sm font-semibold">{format(parseISO(picked), "EEE, d MMM")}</p>{onCreate && <Button size="sm" variant="outline" onClick={() => onCreate(picked)}><Plus className="h-3.5 w-3.5" />Add</Button>}</div>
        {pickedItems.length === 0 ? <p className="text-xs text-muted">Nothing scheduled.</p> : <div className="space-y-1.5">{pickedItems.map((i) => <AgendaRow key={i.id} item={i} />)}</div>}
      </Card>
    </>
  );
}

/* ---------------- Week / day hour grid ---------------- */
const HOUR_PX = 44;
function TimeGrid({ items, days, today, onCreate }: { items: CalItem[]; days: Date[]; today: string; onCreate?: (d: string, t?: string) => void }) {
  const isos = days.map(toISODate);
  const timed = items.filter((i) => isTimed(i) && isos.includes(i.start));
  const earliest = Math.min(8, ...timed.map((i) => Math.floor(mins(i.time!) / 60)));
  const latest = Math.max(21, ...timed.map((i) => Math.ceil(mins(i.endTime && i.endTime > i.time! ? i.endTime : i.time!) / 60) + 1));
  const hours = Array.from({ length: Math.min(24, latest) - earliest }, (_, k) => earliest + k);
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const single = days.length === 1;
  return (
    <Card className="overflow-hidden">
      <div className="scroll-thin overflow-x-auto">
        <div className={cn(single ? "min-w-0" : "min-w-[760px]")}>
          {/* header + all-day row */}
          <div className="grid border-b border-line bg-canvas" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0,1fr))` }}>
            <div />
            {days.map((d) => { const iso = toISODate(d); return <div key={iso} className="border-l border-line px-2 py-1.5 text-center"><p className="text-[10px] font-semibold uppercase text-muted">{format(d, "EEE")}</p><p className={cn("text-base font-semibold", iso === today && "text-primary")}>{format(d, "d")}</p></div>; })}
            <div className="border-t border-line px-1 py-1 text-[10px] text-muted">All day</div>
            {days.map((d) => { const iso = toISODate(d); const all = items.filter((i) => onDay(i, iso) && !isTimed(i)); return (
              <div key={iso} className="space-y-0.5 border-l border-t border-line p-1">{all.slice(0, single ? 20 : 4).map((i) => <Chip key={i.id} item={i} compact />)}{!single && all.length > 4 && <p className="px-1 text-[10px] text-muted">+{all.length - 4} more</p>}</div>); })}
          </div>
          {/* hours */}
          <div className="relative grid" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0,1fr))` }}>
            <div>{hours.map((h) => <div key={h} style={{ height: HOUR_PX }} className="border-b border-line pr-1 text-right text-[10px] text-muted">{format(new Date(2000, 0, 1, h), "h a")}</div>)}</div>
            {days.map((d) => {
              const iso = toISODate(d);
              const list = timed.filter((i) => i.start === iso).sort((a, b) => a.time!.localeCompare(b.time!));
              const cols: CalItem[][] = [];
              const colOf = new Map<string, number>();
              for (const it of list) {
                const s = mins(it.time!), e = it.endTime && mins(it.endTime) > s ? mins(it.endTime) : s + 45;
                let c = cols.findIndex((col) => col.every((o) => { const os = mins(o.time!), oe = o.endTime && mins(o.endTime) > os ? mins(o.endTime) : os + 45; return e <= os || s >= oe; }));
                if (c === -1) { c = cols.length; cols.push([]); }
                cols[c].push(it); colOf.set(it.id, c);
              }
              return (
                <div key={iso} className="relative border-l border-line">
                  {hours.map((h) => <div key={h} style={{ height: HOUR_PX }} className="border-b border-line" onDoubleClick={() => onCreate?.(iso, `${String(h).padStart(2, "0")}:00`)} />)}
                  {iso === today && nowMin / 60 >= earliest && nowMin / 60 <= hours[hours.length - 1] + 1 && <div className="absolute inset-x-0 z-10 h-0.5 bg-danger" style={{ top: ((nowMin - earliest * 60) / 60) * HOUR_PX }} aria-hidden />}
                  {list.map((it) => {
                    const s = mins(it.time!), e = it.endTime && mins(it.endTime) > s ? mins(it.endTime) : s + 45;
                    const n = cols.length, c = colOf.get(it.id)!;
                    const m = KIND_META[it.kind];
                    return (
                      <Link key={it.id} href={it.href} title={`${it.time}–${it.endTime ?? ""} ${it.title}`} className="absolute overflow-hidden rounded-md border-l-[3px] px-1.5 py-0.5 text-[11px] leading-tight hover:z-20 hover:shadow-md"
                        style={{ top: ((s - earliest * 60) / 60) * HOUR_PX + 1, height: Math.max(20, ((e - s) / 60) * HOUR_PX - 2), left: `calc(${(c / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)`, background: `color-mix(in srgb, ${m.color} 16%, var(--surface))`, borderColor: m.color, color: "var(--ink)" }}>
                        <p className="truncate font-semibold">{it.conflict && "⚠ "}{it.title}</p><p className="truncate text-muted">{it.time}{it.endTime ? `–${it.endTime}` : ""}{it.sub ? ` · ${it.sub}` : ""}</p>
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {onCreate && <p className="border-t border-line px-3 py-1.5 text-[11px] text-muted">Tip: double-click an hour slot to schedule a meeting.</p>}
    </Card>
  );
}

/* ---------------- Agenda ---------------- */
function AgendaRow({ item }: { item: CalItem }) {
  const m = KIND_META[item.kind];
  return (
    <Link href={item.href} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 hover:bg-canvas">
      <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: m.color }} />
      <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 truncate text-sm font-medium">{item.conflict && <AlertTriangle className="h-3.5 w-3.5 text-danger" aria-label="Conflict" />}{item.title}</span><span className="block truncate text-xs text-muted">{m.label}{item.sub ? ` · ${item.sub}` : ""}{item.start !== item.end ? ` · ${format(parseISO(item.start), "d MMM")}–${format(parseISO(item.end), "d MMM")}` : ""}</span></span>
      {item.time && <span className="shrink-0 text-xs text-muted">{item.time}{item.endTime ? `–${item.endTime}` : ""}</span>}
    </Link>
  );
}
function Agenda({ items, from, today }: { items: CalItem[]; from: Date; today: string }) {
  const days = Array.from({ length: 14 }, (_, i) => addDays(from, i));
  const any = days.some((d) => items.some((i) => onDay(i, toISODate(d))));
  return (
    <Card>
      {!any ? <EmptyState title="Nothing scheduled" description="No activity in these two weeks for the selected filters." /> : (
        <ul className="divide-y divide-line">{days.map((d) => { const iso = toISODate(d); const list = items.filter((i) => onDay(i, iso)).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "")); if (!list.length) return null; return (
          <li key={iso} className="flex gap-3 px-3 py-3 sm:gap-4 sm:px-4"><div className="w-12 shrink-0 text-center"><p className="text-[10px] font-semibold uppercase text-muted">{format(d, "EEE")}</p><p className={cn("text-xl font-bold", iso === today && "text-primary")}>{format(d, "d")}</p><p className="text-[10px] text-muted">{format(d, "MMM")}</p></div><div className="min-w-0 flex-1 space-y-1">{list.map((i) => <AgendaRow key={i.id} item={i} />)}</div></li>); })}</ul>
      )}
    </Card>
  );
}

/* ---------------- Resource timeline (venue / coordinator) ---------------- */
function Timeline({ items, from, today, resources }: { items: CalItem[]; from: Date; today: string; resources: { label: string; key: (i: CalItem) => string | undefined } }) {
  const days = Array.from({ length: 14 }, (_, i) => addDays(from, i));
  const s0 = toISODate(days[0]), s1 = toISODate(days[13]);
  const rows = new Map<string, CalItem[]>();
  for (const i of items.filter((x) => (x.kind === "event" || x.kind === "meeting") && x.start <= s1 && x.end >= s0)) { const k = resources.key(i); if (k) rows.set(k, [...(rows.get(k) ?? []), i]); }
  const entries = [...rows.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  return (
    <Card className="overflow-hidden">
      <div className="scroll-thin overflow-x-auto">
        <div className="min-w-[900px]">
          <div className="grid border-b border-line bg-canvas text-center text-[10px] text-muted" style={{ gridTemplateColumns: "180px repeat(14, minmax(0,1fr))" }}>
            <div className="px-2 py-2 text-left font-semibold uppercase">{resources.label}</div>
            {days.map((d) => <div key={d.toISOString()} className={cn("border-l border-line py-1", toISODate(d) === today && "bg-primary-soft text-primary")}><p className="font-semibold uppercase">{format(d, "EEE")}</p><p className="text-xs">{format(d, "d")}</p></div>)}
          </div>
          {entries.length === 0 && <EmptyState title="Nothing in this fortnight" />}
          {entries.map(([name, list]) => {
            const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start));
            const lanes: CalItem[][] = [];
            for (const it of sorted) { let l = lanes.findIndex((ln) => ln.every((o) => o.end < it.start || o.start > it.end)); if (l === -1) { l = lanes.length; lanes.push([]); } lanes[l].push(it); }
            const clash = lanes.length > 1 && list.some((a) => list.some((b) => a.id !== b.id && a.kind === "event" && b.kind === "event" && a.start <= b.end && b.start <= a.end));
            return (
              <div key={name} className="grid border-b border-line last:border-b-0" style={{ gridTemplateColumns: "180px 1fr" }}>
                <div className={cn("flex items-center gap-1.5 truncate px-2 py-2 text-xs font-medium", clash && "text-danger")}>{clash && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}<span className="truncate" title={name}>{name}</span></div>
                <div className="relative border-l border-line" style={{ height: lanes.length * 26 + 8 }}>
                  <div className="absolute inset-0 grid grid-cols-14" style={{ gridTemplateColumns: "repeat(14, minmax(0,1fr))" }}>{days.map((d) => <div key={d.toISOString()} className={cn("border-l border-line first:border-l-0", toISODate(d) === today && "bg-primary-soft/40")} />)}</div>
                  {lanes.flatMap((ln, li) => ln.map((it) => {
                    const s = Math.max(0, differenceInCalendarDays(parseISO(it.start), days[0])), e = Math.min(13, differenceInCalendarDays(parseISO(it.end), days[0]));
                    return <Link key={it.id} href={it.href} title={`${it.title} (${it.start} → ${it.end})`} className="absolute flex h-[22px] items-center truncate rounded px-1.5 text-[11px] font-medium text-white hover:brightness-110"
                      style={{ left: `calc(${(s / 14) * 100}% + 2px)`, width: `calc(${((e - s + 1) / 14) * 100}% - 4px)`, top: 4 + li * 26, background: clash && it.kind === "event" ? "var(--danger)" : KIND_META[it.kind].color }}>{it.title}</Link>;
                  }))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <p className="border-t border-line px-3 py-1.5 text-[11px] text-muted">Overlapping bookings on the same {resources.label.toLowerCase()} are shown in red.</p>
    </Card>
  );
}
