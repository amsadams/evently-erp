"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { addDays, format, parseISO, startOfWeek, endOfWeek } from "date-fns";
import { AlertTriangle, CalendarPlus, BellRing, CheckCircle2, Clock, FileText, MapPin, NotebookPen, MessageCircle, Phone, Plus, Search, Video, XCircle } from "lucide-react";
import { z } from "zod";
import { useDB } from "@/stores/db";
import { useCurrentUser } from "@/hooks/use-app";
import { completeMeeting, meetingConflicts, saveMeeting } from "@/services/crm2";
import { buildIcs, downloadText } from "@/lib/ics";
import { fmtDate, todayISO, toISODate } from "@/lib/formatting";
import { PageHeader } from "@/components/layout/page-header";
import { ActionMenu, Modal, TabPanel, TabsRoot, toast } from "@/components/ui/overlays";
import { Alert, Avatar, Badge, Button, Card, EmptyState, Field, Input, Select, Stat, StatusBadge, Textarea } from "@/components/ui/primitives";
import { FormDialog } from "@/components/forms/form-dialog";
import { CalendarView } from "@/features/calendar/calendar-view";
import { MinutesDialog } from "@/features/meetings/minutes-dialog";
import { ReminderPicker } from "@/features/reminders/reminder-picker";
import { usePreview } from "@/components/documents/doc-preview";
import { minutesDoc } from "@/lib/documents/builders";
import { reminderLabel } from "@/lib/calculations/reminders";
import type { DB, Meeting } from "@/types";
import { cn } from "@/lib/utils";

type Quick = "today" | "upcoming" | "week" | "past" | "all";
const MODE_ICON = { "In person": MapPin, Video: Video, Phone: Phone } as const;

function Meetings() {
  const db = useDB() as unknown as DB;
  const router = useRouter();
  const params = useSearchParams();
  const { user, can } = useCurrentUser();
  const w = can("clients.write");
  const [tab, setTab] = React.useState("list");
  const [quick, setQuick] = React.useState<Quick>("upcoming");
  const [sort, setSort] = React.useState<"date" | "client" | "staff">("date");
  const [q, setQ] = React.useState("");
  const [staff, setStaff] = React.useState("");
  const [mine, setMine] = React.useState(false);
  const [edit, setEdit] = React.useState<Partial<Meeting> | null>(null);
  const [done, setDone] = React.useState<Meeting | null>(null);
  const [minutesId, setMinutesId] = React.useState<string | null>(null);
  const minutesFor = db.meetings.find((m) => m.id === minutesId);
  const preview = usePreview();
  const remind = (m: Meeting) => m.reminderMins ?? db.settings.reminders.meetingLeadMins;

  React.useEffect(() => {
    if (params.get("new") === "1") { setEdit({ clientId: params.get("client") ?? undefined, leadId: params.get("lead") ?? undefined, eventId: params.get("event") ?? undefined, date: params.get("date") ?? undefined }); router.replace("/meetings"); }
  }, [params, router]);

  const today = todayISO();
  const wk = [toISODate(startOfWeek(new Date(), { weekStartsOn: 1 })), toISODate(endOfWeek(new Date(), { weekStartsOn: 1 }))];
  const party = (m: Meeting) => db.clients.find((c) => c.id === m.clientId)?.name ?? db.leads.find((l) => l.id === m.leadId)?.name ?? "Internal";
  const list = db.meetings
    .filter((m) => quick === "all" || (quick === "today" ? m.date === today : quick === "upcoming" ? m.date >= today && m.status === "Scheduled" : quick === "week" ? m.date >= wk[0] && m.date <= wk[1] : m.date < today || m.status !== "Scheduled"))
    .filter((m) => (!staff || m.attendeeIds.includes(staff)) && (!mine || m.attendeeIds.includes(user.id)))
    .filter((m) => !q || `${m.title} ${party(m)} ${m.location} ${m.agenda}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => sort === "client" ? party(a).localeCompare(party(b)) : sort === "staff" ? (db.users.find((u) => u.id === a.attendeeIds[0])?.name ?? "").localeCompare(db.users.find((u) => u.id === b.attendeeIds[0])?.name ?? "")
      : quick === "past" ? (b.date + b.start).localeCompare(a.date + a.start) : (a.date + a.start).localeCompare(b.date + b.start));
  const groups = sort === "date" ? list.reduce<Record<string, Meeting[]>>((acc, m) => { (acc[m.date] ??= []).push(m); return acc; }, {}) : { all: list };

  const invite = (m: Meeting) => {
    const client = db.clients.find((c) => c.id === m.clientId); const lead = db.leads.find((l) => l.id === m.leadId);
    const text = `${db.settings.name}: ${m.title}\n${fmtDate(m.date, "EEE dd MMM yyyy")} ${m.start}–${m.end}\n${m.mode}: ${m.location}${m.agenda ? `\nAgenda: ${m.agenda}` : ""}`;
    const phone = (client?.phone ?? lead?.phone ?? "").replace(/[^\d]/g, "");
    return { wa: `https://wa.me/${phone}?text=${encodeURIComponent(text)}`, mail: `mailto:${client?.email ?? lead?.email ?? ""}?subject=${encodeURIComponent(m.title)}&body=${encodeURIComponent(text)}`, phone };
  };

  return (
    <>
      <PageHeader title="Meetings" description="Schedule client and lead meetings, avoid double-booking your team, and capture outcomes and follow-ups."
        actions={w && <Button onClick={() => setEdit({})}><Plus className="h-4 w-4" />Schedule meeting</Button>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Today" value={db.meetings.filter((m) => m.date === today && m.status === "Scheduled").length} />
        <Stat label="This week" value={db.meetings.filter((m) => m.date >= wk[0] && m.date <= wk[1] && m.status !== "Cancelled").length} />
        <Stat label="Awaiting outcome" value={db.meetings.filter((m) => m.date < today && m.status === "Scheduled").length} tone={db.meetings.some((m) => m.date < today && m.status === "Scheduled") ? "warning" : undefined} />
        <Stat label="Completed (all time)" value={db.meetings.filter((m) => m.status === "Completed").length} tone="success" />
      </div>
      <TabsRoot value={tab} onValueChange={setTab} tabs={[{ value: "list", label: "List" }, { value: "calendar", label: "Calendar" }]}>
        <TabPanel value="list">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-1" role="group" aria-label="Quick filter">
              {(["today", "upcoming", "week", "past", "all"] as Quick[]).map((k) => (
                <button key={k} aria-pressed={quick === k} onClick={() => setQuick(k)} className={cn("shrink-0 rounded-md px-3 py-1 text-xs font-medium capitalize", quick === k ? "bg-primary text-primary-fg" : "text-muted hover:bg-subtle")}>{k === "week" ? "This week" : k}</button>
              ))}
            </div>
            <div className="relative w-full lg:w-72"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><Input aria-label="Search meetings" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" /></div>
            <Select aria-label="Sort by" className="w-auto" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="date">Sort: date & time</option><option value="client">Sort: client</option><option value="staff">Sort: staff</option></Select>
            <Select aria-label="Staff" className="w-auto" value={staff} onChange={(e) => setStaff(e.target.value)}><option value="">All staff</option>{db.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
            <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" className="accent-primary" checked={mine} onChange={(e) => setMine(e.target.checked)} />Mine only</label>
          </div>
          {list.length === 0 ? <Card><EmptyState title="No meetings here" description="Try another quick filter or schedule one." action={w ? <Button onClick={() => setEdit({})}>Schedule meeting</Button> : undefined} /></Card> : (
            <div className="space-y-4">
              {Object.entries(groups).map(([date, ms]) => (
                <section key={date}>
                  {sort === "date" && <h3 className={cn("mb-2 text-xs font-semibold uppercase tracking-wide", date === today ? "text-primary" : "text-muted")}>{date === today ? "Today · " : ""}{fmtDate(date, "EEEE, dd MMM yyyy")}</h3>}
                  <div className="grid gap-2 lg:grid-cols-2">
                    {ms.map((m) => {
                      const Icon = MODE_ICON[m.mode];
                      const overdue = m.date < today && m.status === "Scheduled";
                      const inv = invite(m);
                      return (
                        <Card key={m.id} className="p-3">
                          <div className="flex items-start gap-3">
                            <div className="w-14 shrink-0 rounded-lg bg-primary-soft py-1.5 text-center text-primary"><p className="text-sm font-bold">{m.start}</p><p className="text-[10px]">{m.end}</p></div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2"><p className="text-sm font-semibold leading-tight">{m.title}</p><StatusBadge status={overdue ? "Overdue" : m.status} /></div>
                              <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted"><Icon className="h-3 w-3 shrink-0" />{m.location}</p>
                              <p className="mt-0.5 text-xs text-muted">With <span className="font-medium text-ink">{party(m)}</span>{m.eventId && <> · <Link className="text-primary hover:underline" href={`/events/${m.eventId}`}>{db.events.find((e) => e.id === m.eventId)?.ref}</Link></>}</p>
                              <div className="mt-2 flex items-center justify-between gap-2">
                                <div className="flex -space-x-1.5">{m.attendeeIds.map((a) => <Avatar key={a} name={db.users.find((u) => u.id === a)?.name ?? "?"} className="h-6 w-6 border-2 border-surface text-[9px]" />)}</div>
                                <ActionMenu trigger={<Button size="sm" variant="outline">Actions</Button>} items={[
                                  ...(w && m.status !== "Cancelled" ? [{ label: m.record ? "Edit minutes" : "Write minutes", icon: <NotebookPen className="h-4 w-4" />, onSelect: () => setMinutesId(m.id) }] : []),
                                  ...(m.record ? [{ label: "Minutes PDF", icon: <FileText className="h-4 w-4" />, onSelect: () => preview.show(minutesDoc(db, m)) }] : []),
                                  ...(w && m.status === "Scheduled" ? [{ label: "Record outcome", icon: <CheckCircle2 className="h-4 w-4" />, onSelect: () => setDone(m) }, { label: "Reschedule / edit", icon: <Clock className="h-4 w-4" />, onSelect: () => setEdit(m) }] : []),
                                  { label: "Add to my calendar (.ics)", icon: <CalendarPlus className="h-4 w-4" />, onSelect: () => downloadText(`${m.title.replace(/[^\w]+/g, "-")}.ics`, buildIcs({ uid: m.id, title: m.title, date: m.date, start: m.start, end: m.end, location: m.location, description: m.agenda, organizer: db.settings.name, alarmsMin: remind(m) })) },
                                  { label: "Send invite on WhatsApp", icon: <MessageCircle className="h-4 w-4" />, disabled: !inv.phone, onSelect: () => window.open(inv.wa, "_blank", "noopener") },
                                  { label: "Send invite by email", onSelect: () => { window.location.href = inv.mail; } },
                                  ...(w && m.status === "Scheduled" ? [{ label: "Cancel meeting", icon: <XCircle className="h-4 w-4" />, danger: true, separatorBefore: true, onSelect: () => { completeMeeting(m.id, { status: "Cancelled", outcome: "Cancelled", minutes: "" }); toast.info("Meeting cancelled"); } }] : []),
                                ]} />
                              </div>
                              {m.status === "Scheduled" && !overdue && remind(m).length > 0 && <p className="mt-2 flex items-center gap-1 text-[11px] text-muted"><BellRing className="h-3 w-3 shrink-0" />{remind(m).map(reminderLabel).join(", ")}</p>}
                              {m.record && <button onClick={() => setMinutesId(m.id)} className="mt-2 flex w-full items-center gap-2 rounded-md border border-line p-2 text-left text-xs hover:bg-subtle"><NotebookPen className="h-3.5 w-3.5 shrink-0 text-primary" /><span className="min-w-0 flex-1 truncate">Minutes: {m.record.decisions.length} decision{m.record.decisions.length === 1 ? "" : "s"}, {m.record.actions.length} action{m.record.actions.length === 1 ? "" : "s"}</span><span className="text-muted">v{m.record.version}</span></button>}
                              {m.status === "Completed" && m.outcome && <p className="mt-2 rounded-md bg-canvas p-2 text-xs text-muted"><strong className="text-ink">Outcome:</strong> {m.outcome}</p>}
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </TabPanel>
        <TabPanel value="calendar">
          <CalendarView items={db.meetings.filter((m) => m.status !== "Cancelled").map((m) => ({ id: m.id, kind: "meeting" as const, title: m.title, sub: `${party(m)} · ${m.mode}`, start: m.date, end: m.date, time: m.start, endTime: m.end, href: "/meetings" }))} initialView="week" />
        </TabPanel>
      </TabsRoot>

      {preview.node}
      {minutesFor && <MinutesDialog key={minutesFor.id} meeting={minutesFor} readOnly={!w} onClose={() => setMinutesId(null)} onPreview={preview.show} />}
      {edit && <MeetingDialog initial={edit} onClose={() => setEdit(null)} />}
      <FormDialog open={!!done} onOpenChange={(o) => !o && setDone(null)} title="Record meeting outcome" description={done?.title} size="md" submitLabel="Save outcome"
        schema={z.object({ status: z.enum(["Completed", "No show", "Cancelled"]), outcome: z.string().min(3, "Summarise the outcome"), minutes: z.string().optional(), followUpAt: z.string().optional() })}
        fields={[{ name: "status", label: "Result", type: "select", required: true, options: ["Completed", "No show", "Cancelled"].map((s) => ({ value: s, label: s })) }, { name: "followUpAt", label: "Follow-up on (creates a task)", type: "date" },
          { name: "outcome", label: "Outcome", type: "textarea", required: true }, { name: "minutes", label: "Minutes (saved to the client's history)", type: "textarea" }]}
        defaultValues={{ status: "Completed", outcome: "", minutes: "", followUpAt: "" }}
        onSubmit={(v: any) => { const r = completeMeeting(done!.id, { ...v, followUpAt: v.followUpAt || undefined }); if (!r.ok) return r.error; toast.success("Outcome saved", v.followUpAt ? "Follow-up task created." : undefined); }} />
    </>
  );
}

function MeetingDialog({ initial, onClose }: { initial: Partial<Meeting>; onClose: () => void }) {
  const db = useDB() as unknown as DB;
  const { user } = useCurrentUser();
  const [m, setM] = React.useState<Partial<Meeting>>(() => ({ title: "", date: toISODate(addDays(new Date(), 1)), start: "11:00", end: "12:00", mode: "In person", location: db.settings.address.split(",").slice(0, 2).join(","), attendeeIds: [user.id], agenda: "", ...Object.fromEntries(Object.entries(initial).filter(([, v]) => v !== undefined)) }));
  const [err, setErr] = React.useState("");
  const set = (p: Partial<Meeting>) => setM((x) => ({ ...x, ...p }));
  const withVal = m.clientId ? `c:${m.clientId}` : m.leadId ? `l:${m.leadId}` : "";
  const conflicts = m.date && m.start && m.end ? meetingConflicts(db, { id: m.id ?? "", date: m.date, start: m.start, end: m.end, attendeeIds: m.attendeeIds ?? [] }) : [];
  const save = () => {
    setErr("");
    const r = saveMeeting({ id: m.id, title: m.title ?? "", clientId: m.clientId, leadId: m.leadId, eventId: m.eventId || undefined, date: m.date!, start: m.start!, end: m.end!, mode: m.mode!, location: m.location ?? "", attendeeIds: m.attendeeIds ?? [], agenda: m.agenda ?? "", followUpAt: m.followUpAt, reminderMins: m.reminderMins });
    if (!r.ok) { setErr(r.error); return; }
    toast.success(m.id ? "Meeting updated" : "Meeting scheduled", r.data.warnings[0] ? `Heads-up: ${r.data.warnings[0]}` : "Attendees were notified.");
    onClose();
  };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={m.id ? "Edit meeting" : "Schedule meeting"} size="lg"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save}>{m.id ? "Save" : "Schedule"}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {err && <Alert tone="danger" className="sm:col-span-2">{err}</Alert>}
        <Field label="Title" required className="sm:col-span-2"><Input value={m.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Proposal walkthrough" autoFocus /></Field>
        <Field label="With (client or lead)">
          <Select value={withVal} onChange={(e) => { const [k, id] = e.target.value.split(":"); set({ clientId: k === "c" ? id : undefined, leadId: k === "l" ? id : undefined }); }}>
            <option value="">Internal meeting</option>
            <optgroup label="Clients">{db.clients.filter((c) => !c.archived).map((c) => <option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}</optgroup>
            <optgroup label="Open leads">{db.leads.filter((l) => !["Won", "Lost"].includes(l.stage)).map((l) => <option key={l.id} value={`l:${l.id}`}>{l.name} (lead)</option>)}</optgroup>
          </Select>
        </Field>
        <Field label="Related event (optional)"><Select value={m.eventId ?? ""} onChange={(e) => set({ eventId: e.target.value || undefined })}><option value="">—</option>{db.events.filter((e) => e.status !== "Cancelled").map((e) => <option key={e.id} value={e.id}>{e.ref} · {e.title}</option>)}</Select></Field>
        <Field label="Date" required><Input type="date" value={m.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2"><Field label="Start" required><Input type="time" value={m.start} onChange={(e) => set({ start: e.target.value })} /></Field><Field label="End" required><Input type="time" value={m.end} onChange={(e) => set({ end: e.target.value })} /></Field></div>
        <Field label="Mode"><Select value={m.mode} onChange={(e) => set({ mode: e.target.value as Meeting["mode"] })}><option>In person</option><option>Video</option><option>Phone</option></Select></Field>
        <Field label={m.mode === "Video" ? "Meeting link" : m.mode === "Phone" ? "Phone number" : "Location"}><Input value={m.location} onChange={(e) => set({ location: e.target.value })} /></Field>
        <div className="sm:col-span-2">
          <p className="mb-1.5 text-xs font-medium text-muted">Staff attending *</p>
          <div className="flex flex-wrap gap-2">{db.users.filter((u) => u.active).map((u) => { const on = m.attendeeIds?.includes(u.id); return (
            <button key={u.id} type="button" aria-pressed={on} onClick={() => set({ attendeeIds: on ? m.attendeeIds!.filter((x) => x !== u.id) : [...(m.attendeeIds ?? []), u.id] })} className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", on ? "border-primary bg-primary-soft text-primary" : "border-line text-muted hover:bg-subtle")}>
              <Avatar name={u.name} className="h-5 w-5 text-[8px]" />{u.name}</button>); })}</div>
        </div>
        <div className="sm:col-span-2"><ReminderPicker label="Remind attendees" value={m.reminderMins ?? db.settings.reminders.meetingLeadMins} onChange={(v) => set({ reminderMins: v })} /></div>
        {conflicts.length > 0 && <Alert tone="warning" className="sm:col-span-2"><span className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />Double-booking: {conflicts.join("; ")}</span></Alert>}
        <Field label="Agenda" className="sm:col-span-2"><Textarea value={m.agenda} onChange={(e) => set({ agenda: e.target.value })} /></Field>
      </div>
      <Badge tone="neutral" dot={false} className="mt-3">Invites can be sent by WhatsApp, email or calendar file after saving.</Badge>
    </Modal>
  );
}

export default function MeetingsPage() { return <Suspense><Meetings /></Suspense>; }
void format; void parseISO;
