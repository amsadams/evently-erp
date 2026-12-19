"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarClock, CheckSquare, Filter, Briefcase } from "lucide-react";
import { useDB } from "@/stores/db";
import { openCreate } from "@/stores/ui";
import { allConflicts } from "@/lib/calculations/conflicts";
import { fmtDate } from "@/lib/formatting";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, Button, Card, Select } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlays";
import { CalendarView } from "@/features/calendar/calendar-view";
import { KIND_META, buildCalendarItems, type CalItem, type ItemKind } from "@/features/calendar/items";
import type { DB } from "@/types";
import { cn } from "@/lib/utils";

export default function CalendarPage() {
  const db = useDB() as unknown as DB;
  const router = useRouter();
  const all = React.useMemo(() => buildCalendarItems(db), [db]);
  const [kinds, setKinds] = React.useState<ItemKind[]>(["event", "function", "meeting", "vendor", "task", "payment", "milestone"]);
  const [eventId, setEventId] = React.useState("");
  const [deptId, setDeptId] = React.useState("");
  const [coord, setCoord] = React.useState("");
  const [vendor, setVendor] = React.useState("");
  const [group, setGroup] = React.useState<"venue" | "coordinator">("venue");
  const [showFilters, setShowFilters] = React.useState(false);
  const [create, setCreate] = React.useState<{ date: string; time?: string } | null>(null);
  const items = all.filter((i) => kinds.includes(i.kind) && (!eventId || i.eventId === eventId) && (!deptId || i.deptId === deptId) && (!coord || i.coordinatorId === coord) && (!vendor || i.vendorId === vendor));
  const conflicts = React.useMemo(() => allConflicts(db), [db]);
  const toggle = (k: ItemKind) => setKinds((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));
  const active = [eventId, deptId, coord, vendor].filter(Boolean).length;
  const resources = group === "venue"
    ? { label: "Venue", key: (i: CalItem) => i.venue ?? (i.kind === "meeting" ? undefined : undefined) }
    : { label: "Coordinator", key: (i: CalItem) => db.users.find((u) => u.id === i.coordinatorId)?.name };

  return (
    <>
      <PageHeader title="Calendar" description="Events, functions, meetings, vendor setups, deadlines and milestones — with clash detection."
        actions={<>
          <Button variant="outline" className="lg:hidden" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}><Filter className="h-4 w-4" />Filters{active ? ` (${active})` : ""}</Button>
          <Select aria-label="Timeline grouping" className="w-auto" value={group} onChange={(e) => setGroup(e.target.value as typeof group)}><option value="venue">Timeline by venue</option><option value="coordinator">Timeline by coordinator</option></Select>
        </>} />
      {conflicts.length > 0 && (
        <Alert tone="warning" title={`${conflicts.length} conflict${conflicts.length > 1 ? "s" : ""} detected`} className="mb-4">
          <ul className="mt-1 list-disc pl-4">{conflicts.slice(0, 3).map((c, i) => <li key={i}>{c.message}</li>)}</ul>
          <span className="mt-1 flex items-center gap-1"><AlertTriangle className="h-3 w-3" />Use the Timeline view to see clashes per venue or coordinator.</span>
        </Alert>
      )}
      <Card className={cn("mb-4 p-3", !showFilters && "max-lg:hidden")}>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Select aria-label="Filter by event" value={eventId} onChange={(e) => setEventId(e.target.value)}><option value="">All events</option>{db.events.map((e) => <option key={e.id} value={e.id}>{e.ref} · {e.title}</option>)}</Select>
          <Select aria-label="Filter by department" value={deptId} onChange={(e) => setDeptId(e.target.value)}><option value="">All departments</option>{db.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
          <Select aria-label="Filter by coordinator" value={coord} onChange={(e) => setCoord(e.target.value)}><option value="">All coordinators / staff</option>{db.users.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
          <Select aria-label="Filter by vendor" value={vendor} onChange={(e) => setVendor(e.target.value)}><option value="">All vendors</option>{db.vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Activity types">
          {(Object.keys(KIND_META) as ItemKind[]).map((k) => (
            <button key={k} aria-pressed={kinds.includes(k)} onClick={() => toggle(k)} className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-opacity", kinds.includes(k) ? "border-transparent" : "border-line bg-surface text-muted opacity-70")}
              style={kinds.includes(k) ? { background: `color-mix(in srgb, ${KIND_META[k].color} 14%, transparent)`, color: KIND_META[k].color } : undefined}>
              <span className="h-2 w-2 rounded-full" style={{ background: KIND_META[k].color }} />{KIND_META[k].label}<span className="text-[10px] opacity-70">{all.filter((i) => i.kind === k).length}</span>
            </button>
          ))}
          {active > 0 && <button className="text-xs text-muted underline" onClick={() => { setEventId(""); setDeptId(""); setCoord(""); setVendor(""); }}>Clear filters</button>}
        </div>
      </Card>
      <CalendarView items={items} storageKey="evently-cal-view" resources={resources} onCreate={(date, time) => setCreate({ date, time })} />

      <Modal open={!!create} onOpenChange={(o) => !o && setCreate(null)} title={`Add on ${create ? fmtDate(create.date, "EEE dd MMM yyyy") : ""}${create?.time ? ` at ${create.time}` : ""}`} size="sm">
        <div className="grid gap-2">
          <Button variant="outline" className="justify-start" onClick={() => { router.push(`/meetings?new=1&date=${create!.date}`); setCreate(null); }}><CalendarClock className="h-4 w-4" />Schedule a meeting</Button>
          <Button variant="outline" className="justify-start" onClick={() => { openCreate("task", { due: create!.date }); setCreate(null); }}><CheckSquare className="h-4 w-4" />Add a task due this day</Button>
          <Button variant="outline" className="justify-start" onClick={() => { router.push(`/events/new?date=${create!.date}`); setCreate(null); }}><Briefcase className="h-4 w-4" />Create an event starting this day</Button>
        </div>
      </Modal>
    </>
  );
}
