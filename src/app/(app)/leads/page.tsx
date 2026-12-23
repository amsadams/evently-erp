"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Briefcase, CalendarClock, CalendarPlus, Flame, MoreHorizontal, Pencil, Plus, Snowflake, Sun, UserPlus } from "lucide-react";
import { useDB } from "@/stores/db";
import { openCreate, openEdit } from "@/stores/ui";
import { useCurrentUser } from "@/hooks/use-app";
import { convertLeadToClient, moveLead } from "@/services/events";
import { assignLeadOwner, setLeadTemperature } from "@/services/crm2";
import { buildIcs, downloadText } from "@/lib/ics";
import { moneyCompact, fmtDate, todayISO } from "@/lib/formatting";
import { PageHeader } from "@/components/layout/page-header";
import { KanbanBoard } from "@/components/ui/kanban";
import { ActionMenu, TabPanel, TabsRoot, toast } from "@/components/ui/overlays";
import { Avatar, Badge, Button, Stat, StatusBadge } from "@/components/ui/primitives";
import { DataTable } from "@/components/tables/data-table";
import { LEAD_STAGES, LEAD_TEMPERATURES, type Lead, type LeadTemperature } from "@/types";
import { cn } from "@/lib/utils";

const STAGE_DOT: Record<string, string> = { New: "bg-info", Contacted: "bg-primary", Proposal: "bg-warning", Negotiation: "bg-amber", Won: "bg-success", Lost: "bg-danger" };
const TEMP: Record<LeadTemperature, { icon: React.ComponentType<{ className?: string }>; cls: string }> = {
  Hot: { icon: Flame, cls: "bg-danger-soft text-danger" }, Warm: { icon: Sun, cls: "bg-warning-soft text-warning" }, Cold: { icon: Snowflake, cls: "bg-info-soft text-info" },
};

function TemperatureBadge({ t }: { t: LeadTemperature }) {
  const T = TEMP[t]; return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", T.cls)}><T.icon className="h-3 w-3" />{t}</span>;
}

export default function LeadsPage() {
  const leads = useDB((s) => s.leads);
  const types = useDB((s) => s.eventTypes);
  const users = useDB((s) => s.users);
  const reminders = useDB((s) => s.settings.reminders);
  const router = useRouter();
  const { user, can } = useCurrentUser();
  const w = can("clients.write");
  const [view, setView] = React.useState("board");
  const [temps, setTemps] = React.useState<LeadTemperature[]>([]);
  const [mine, setMine] = React.useState(false);
  const today = todayISO();
  const shown = leads.filter((l) => (!temps.length || temps.includes(l.temperature ?? "Warm")) && (!mine || l.ownerId === user.id));
  const open = shown.filter((l) => !["Won", "Lost"].includes(l.stage));
  const bySource = leads.reduce<Record<string, number>>((a, l) => ({ ...a, [l.source]: (a[l.source] ?? 0) + 1 }), {});
  const closed = leads.filter((l) => ["Won", "Lost"].includes(l.stage));
  const winRate = closed.length ? Math.round((closed.filter((l) => l.stage === "Won").length / closed.length) * 100) : 0;

  const toClient = (l: Lead) => { const c = convertLeadToClient(l.id); if (c) { toast.success("Converted to client", l.name); router.push(`/clients/${c}`); } };
  const toEvent = (l: Lead) => { const cid = convertLeadToClient(l.id); if (cid) router.push(`/events/new?client=${cid}&lead=${l.id}`); };
  const actions = (l: Lead) => [
    { label: "Edit lead", icon: <Pencil className="h-4 w-4" />, onSelect: () => openEdit("lead", l.id) },
    { label: l.clientId ? "Open client" : "Convert to client", icon: <UserPlus className="h-4 w-4" />, onSelect: () => (l.clientId ? router.push(`/clients/${l.clientId}`) : toClient(l)) },
    { label: l.eventId ? "Open event" : "Create event from lead", icon: <Briefcase className="h-4 w-4" />, onSelect: () => (l.eventId ? router.push(`/events/${l.eventId}`) : toEvent(l)) },
    { label: "Schedule meeting", icon: <CalendarPlus className="h-4 w-4" />, onSelect: () => router.push(`/meetings?new=1&lead=${l.id}`) },
    ...(l.followUpAt ? [{ label: "Add follow-up to my calendar", icon: <CalendarClock className="h-4 w-4" />, onSelect: () => { const t = l.followUpTime || reminders.defaultFollowUpTime; const end = `${String(Math.min(23, Number(t.slice(0, 2)))).padStart(2, "0")}:${t.slice(3) < "45" ? String(Number(t.slice(3)) + 15).padStart(2, "0") : "59"}`; downloadText(`follow-up-${l.id}.ics`, buildIcs({ uid: `lead-${l.id}`, title: `Follow up: ${l.name}`, date: l.followUpAt!, start: t, end, description: `${l.phone} ${l.notes}`.trim(), alarmsMin: reminders.followUpLeadMins })); } }] : []),
    ...LEAD_TEMPERATURES.filter((t) => t !== (l.temperature ?? "Warm")).map((t, i) => ({ label: `Mark ${t}`, onSelect: () => setLeadTemperature(l.id, t), separatorBefore: i === 0 })),
    ...users.filter((u) => u.active && u.id !== l.ownerId).map((u, i) => ({ label: `Assign to ${u.name}`, onSelect: () => assignLeadOwner(l.id, u.id), separatorBefore: i === 0 })),
    ...LEAD_STAGES.filter((s) => s !== l.stage).map((s, i) => ({ label: `Move to ${s}`, onSelect: () => moveLead(l.id, s), separatorBefore: i === 0 })),
  ];

  const card = (l: Lead) => {
    const owner = users.find((u) => u.id === l.ownerId);
    const overdue = l.followUpAt && l.followUpAt < today && !["Won", "Lost"].includes(l.stage);
    return (
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <button onClick={() => openEdit("lead", l.id)} className="text-left text-sm font-semibold leading-tight hover:text-primary">{l.name}</button>
          <TemperatureBadge t={l.temperature ?? "Warm"} />
        </div>
        <p className="text-xs text-muted">{types.find((t) => t.id === l.eventTypeId)?.name} · {l.guests} guests · {fmtDate(l.expectedDate, "dd MMM yy")}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="neutral" dot={false}>{l.source}</Badge>
          {l.budget > 0 && <Badge tone="primary" dot={false}>{moneyCompact(l.budget)}</Badge>}
          {l.followUpAt && <Badge tone={overdue ? "danger" : "info"} dot={false}><CalendarClock className="mr-1 inline h-3 w-3" />{fmtDate(l.followUpAt, "dd MMM")}{l.followUpTime ? `, ${l.followUpTime}` : ""}</Badge>}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-line pt-2">
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted">{owner && <Avatar name={owner.name} className="h-5 w-5 text-[8px]" />}<span className="truncate">{owner?.name ?? "Unassigned"}</span></span>
          {w && (l.clientId ? (l.eventId ? <span className="text-[11px] font-medium text-success">Event created</span> : <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => toEvent(l)}><Briefcase className="h-3 w-3" />Event</Button>)
            : !["Lost"].includes(l.stage) && <Button size="sm" className="h-7 px-2 text-[11px]" onClick={() => toClient(l)}><UserPlus className="h-3 w-3" />To client</Button>)}
          {w && <ActionMenu trigger={<button aria-label={`Actions for ${l.name}`} className="rounded p-0.5 text-muted hover:bg-subtle"><MoreHorizontal className="h-4 w-4" /></button>} items={actions(l)} />}
        </div>
      </div>
    );
  };

  return (
    <>
      <PageHeader title="Leads & enquiries" description="Qualify enquiries as hot, warm or cold, assign an owner, and convert them to clients and bookings."
        actions={w && <Button onClick={() => openCreate("lead")}><Plus className="h-4 w-4" />Capture lead</Button>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Open leads" value={open.length} />
        <Stat label="🔥 Hot leads" value={open.filter((l) => l.temperature === "Hot").length} tone="danger" />
        <Stat label="Pipeline value" value={moneyCompact(open.reduce((a, l) => a + l.budget, 0))} basis="Estimated" />
        <Stat label="Follow-ups due" value={open.filter((l) => l.followUpAt && l.followUpAt <= today).length} tone={open.some((l) => l.followUpAt && l.followUpAt < today) ? "warning" : undefined} />
        <Stat label="Win rate" value={`${winRate}%`} sub={`${closed.length} closed`} />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted">Temperature:</span>
        {LEAD_TEMPERATURES.map((t) => { const on = temps.includes(t); const T = TEMP[t]; return (
          <button key={t} aria-pressed={on} onClick={() => setTemps((x) => (on ? x.filter((y) => y !== t) : [...x, t]))} className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium", on ? cn("border-transparent", T.cls) : "border-line text-muted hover:bg-subtle")}>
            <T.icon className="h-3 w-3" />{t} <span className="opacity-70">{leads.filter((l) => (l.temperature ?? "Warm") === t && !["Won", "Lost"].includes(l.stage)).length}</span></button>); })}
        <label className="ml-1 flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" className="accent-primary" checked={mine} onChange={(e) => setMine(e.target.checked)} />My leads</label>
        {(temps.length > 0 || mine) && <button className="text-xs text-muted underline" onClick={() => { setTemps([]); setMine(false); }}>Clear</button>}
      </div>
      <TabsRoot value={view} onValueChange={setView} tabs={[{ value: "board", label: "Pipeline board" }, { value: "list", label: "List" }]}>
        <TabPanel value="board">
          <KanbanBoard columns={LEAD_STAGES.map((s) => ({ id: s, label: s, tone: STAGE_DOT[s] }))} items={shown} columnOf={(l) => l.stage} renderCard={card}
            onMove={(l, stage) => { if (!w) return; moveLead(l.id, stage as Lead["stage"]); toast.success(`${l.name} → ${stage}`); }} />
        </TabPanel>
        <TabPanel value="list">
          <DataTable data={shown} csvName="leads" searchText={(l) => `${l.name} ${l.source} ${l.notes} ${l.temperature}`} onRowClick={(l) => openEdit("lead", l.id)}
            filters={[{ key: "stage", label: "Stage", options: [...LEAD_STAGES], get: (l) => l.stage }, { key: "source", label: "Source", options: Object.keys(bySource), get: (l) => l.source }, { key: "owner", label: "Owner", options: users.map((u) => u.name), get: (l) => users.find((u) => u.id === l.ownerId)?.name ?? "" }]}
            columns={[
              { accessorKey: "name", header: "Lead", cell: ({ row: { original: l } }) => <div><p className="font-medium">{l.name}</p><p className="text-xs text-muted">{l.phone}</p></div> },
              { id: "temp", accessorFn: (l) => l.temperature ?? "Warm", header: "Temp.", cell: ({ row }) => <TemperatureBadge t={row.original.temperature ?? "Warm"} /> },
              { accessorKey: "source", header: "Source" },
              { accessorKey: "stage", header: "Stage", cell: ({ row }) => <StatusBadge status={row.original.stage} /> },
              { id: "owner", accessorFn: (l) => users.find((u) => u.id === l.ownerId)?.name ?? "", header: "Owner" },
              { accessorKey: "expectedDate", header: "Event date", cell: ({ row }) => fmtDate(row.original.expectedDate) },
              { accessorKey: "budget", header: "Budget", cell: ({ row }) => moneyCompact(row.original.budget) },
              { accessorKey: "followUpAt", header: "Follow-up", cell: ({ row }) => fmtDate(row.original.followUpAt) },
              { id: "act", header: "", enableSorting: false, cell: ({ row: { original: l } }) => w ? <div onClick={(e) => e.stopPropagation()}><ActionMenu trigger={<Button size="sm" variant="ghost">Actions</Button>} items={actions(l)} /></div> : null },
            ]} />
        </TabPanel>
      </TabsRoot>
    </>
  );
}
