"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as React from "react";
import { CheckCircle2, ClipboardPaste, Copy, ExternalLink, FileText, Mail, MessageCircle, MessageSquareHeart, Pencil, Plus, Star, Trash2, Users } from "lucide-react";
import { z } from "zod";
import { useDB } from "@/stores/db";
import { useCurrentUser } from "@/hooks/use-app";
import { createFeedbackLink, deleteGuest, deleteRunItem, importGuests, saveGuest, saveRunItem, setCrew, setRsvp, toggleRunDone } from "@/services/crm2";
import { runOfShowDoc } from "@/lib/documents/builders";
import { appOrigin, encodePayload } from "@/lib/share";
import { fmtDate, fmtDateTime } from "@/lib/formatting";
import { Alert, Avatar, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Select, Stat, StatusBadge, Textarea } from "@/components/ui/primitives";
import { Modal, confirm, toast } from "@/components/ui/overlays";
import { FormDialog } from "@/components/forms/form-dialog";
import { DataTable } from "@/components/tables/data-table";
import { usePreview } from "@/components/documents/doc-preview";
import type { CrewAssignment, DB, Guest, RunItem } from "@/types";
import { cn } from "@/lib/utils";

/* ============================ Guests & RSVP ============================ */
export function GuestsTab({ eventId }: { eventId: string }) {
  const db = useDB() as unknown as DB;
  const { can } = useCurrentUser();
  const w = can("events.write");
  const ev = db.events.find((e) => e.id === eventId)!;
  const guests = db.guests.filter((g) => g.eventId === eventId);
  const [edit, setEdit] = React.useState<Partial<Guest> | null>(null);
  const [paste, setPaste] = React.useState(false);
  const [text, setText] = React.useState("");
  const pax = (s: Guest["rsvp"][]) => guests.filter((g) => s.includes(g.rsvp)).reduce((a, g) => a + g.pax, 0);

  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Invited (pax)" value={guests.reduce((a, g) => a + g.pax, 0)} sub={`${guests.length} invitations`} />
        <Stat label="Attending" value={pax(["Accepted"])} tone="success" sub={`of ${ev.guests} planned`} />
        <Stat label="Maybe" value={pax(["Maybe"])} tone="warning" />
        <Stat label="Awaiting reply" value={pax(["Pending"])} />
        <Stat label="Declined" value={pax(["Declined"])} tone="danger" />
      </div>
      <div className="mb-3 flex flex-wrap justify-end gap-2">
        {w && <Button variant="outline" onClick={() => { setText(""); setPaste(true); }}><ClipboardPaste className="h-4 w-4" />Paste list</Button>}
        {w && <Button onClick={() => setEdit({ eventId, rsvp: "Pending", pax: 1, side: "Host" })}><Plus className="h-4 w-4" />Add guest</Button>}
      </div>
      <DataTable data={guests} csvName={`guests-${ev.ref}`} pageSize={15} searchText={(g) => `${g.name} ${g.phone} ${g.group} ${g.table} ${g.dietary}`}
        filters={[{ key: "rsvp", label: "RSVP", options: ["Pending", "Accepted", "Maybe", "Declined"], get: (g) => g.rsvp }, { key: "side", label: "Side", options: [...new Set(guests.map((g) => g.side))], get: (g) => g.side }]}
        empty={{ title: "No guests yet", description: "Add guests one by one or paste a list from a spreadsheet." }}
        columns={[
          { accessorKey: "name", header: "Guest", cell: ({ row: { original: g } }) => <div><p className="font-medium">{g.name}</p><p className="text-xs text-muted">{g.phone}</p></div> },
          { accessorKey: "side", header: "Side" }, { accessorKey: "group", header: "Group" }, { accessorKey: "pax", header: "Pax" },
          { accessorKey: "rsvp", header: "RSVP", cell: ({ row: { original: g } }) => w ? <select aria-label={`RSVP for ${g.name}`} value={g.rsvp} onChange={(e) => setRsvp(g.id, e.target.value as Guest["rsvp"])} className="h-7 rounded-md border border-line bg-surface px-1.5 text-xs">{["Pending", "Accepted", "Maybe", "Declined"].map((s) => <option key={s}>{s}</option>)}</select> : <StatusBadge status={g.rsvp} /> },
          { accessorKey: "dietary", header: "Dietary" }, { accessorKey: "table", header: "Table" }, { accessorKey: "accommodation", header: "Stay" },
          { id: "act", header: "", enableSorting: false, cell: ({ row: { original: g } }) => w ? <div className="flex justify-end"><Button size="icon" variant="ghost" aria-label={`Edit ${g.name}`} onClick={() => setEdit(g)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label={`Remove ${g.name}`} onClick={async () => { if (await confirm({ title: `Remove ${g.name}?`, message: "The guest is removed from the list.", danger: true, confirmLabel: "Remove" })) deleteGuest(g.id); }}><Trash2 className="h-4 w-4" /></Button></div> : null },
        ]} />
      <FormDialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title={edit?.id ? "Edit guest" : "Add guest"} size="md"
        schema={z.object({ name: z.string().min(2, "Name is required"), phone: z.string().optional(), email: z.string().optional(), side: z.string().min(1), group: z.string().optional(), rsvp: z.enum(["Pending", "Accepted", "Maybe", "Declined"]), pax: z.number().int().min(1).max(20), dietary: z.string().optional(), table: z.string().optional(), accommodation: z.string().optional(), notes: z.string().optional() })}
        fields={[{ name: "name", label: "Name", required: true }, { name: "phone", label: "Phone" }, { name: "side", label: "Side / host", type: "select", required: true, options: ["Bride", "Groom", "Host", "Corporate", "VIP", "Other"].map((s) => ({ value: s, label: s })) }, { name: "group", label: "Group (family, friends…)" },
          { name: "rsvp", label: "RSVP", type: "select", required: true, options: ["Pending", "Accepted", "Maybe", "Declined"].map((s) => ({ value: s, label: s })) }, { name: "pax", label: "Pax", type: "number", min: 1 },
          { name: "dietary", label: "Dietary needs" }, { name: "table", label: "Table" }, { name: "accommodation", label: "Accommodation" }, { name: "email", label: "Email" }, { name: "notes", label: "Notes", type: "textarea" }]}
        defaultValues={{ name: edit?.name ?? "", phone: edit?.phone ?? "", email: edit?.email ?? "", side: edit?.side ?? "Host", group: edit?.group ?? "", rsvp: edit?.rsvp ?? "Pending", pax: edit?.pax ?? 1, dietary: edit?.dietary ?? "", table: edit?.table ?? "", accommodation: edit?.accommodation ?? "", notes: edit?.notes ?? "" }}
        onSubmit={(v: any) => { const r = saveGuest({ eventId, ...v, id: edit?.id, email: v.email ?? "", group: v.group ?? "", dietary: v.dietary ?? "", table: v.table ?? "", accommodation: v.accommodation ?? "", notes: v.notes ?? "", phone: v.phone ?? "" }); if (!r.ok) return r.error; toast.success("Guest saved"); }} />
      <Modal open={paste} onOpenChange={setPaste} title="Paste guest list" size="md" description="One guest per line: Name, phone, side, pax — copy straight from Excel or Google Sheets."
        footer={<><Button variant="outline" onClick={() => setPaste(false)}>Cancel</Button><Button disabled={!text.trim()} onClick={() => { const r = importGuests(eventId, text); if (!r.ok) { toast.error(r.error); return; } toast.success(`${r.data} guests added`); setPaste(false); }}>Import</Button></>}>
        <Textarea className="min-h-[180px] font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder={"Asha Menon, +91 98200 00001, Bride, 2\nVikram Rao, +91 98200 00002, Groom, 3"} />
      </Modal>
    </>
  );
}

/* ============================ Run of show ============================ */
export function RunOfShowTab({ eventId }: { eventId: string }) {
  const db = useDB() as unknown as DB;
  const { can } = useCurrentUser();
  const w = can("events.write");
  const preview = usePreview();
  const ev = db.events.find((e) => e.id === eventId)!;
  const items = db.runOfShow.filter((r) => r.eventId === eventId).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const days = [...new Set(items.map((i) => i.date))];
  const [edit, setEdit] = React.useState<Partial<RunItem> | null>(null);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">Minute-by-minute cue sheet for the event days. Share it with crew and vendors as a PDF.</p>
        <div className="flex gap-2">
          <Button variant="outline" disabled={!items.length} onClick={() => preview.show(runOfShowDoc(db, eventId))}><FileText className="h-4 w-4" />Cue sheet PDF</Button>
          {w && <Button onClick={() => setEdit({ eventId, date: ev.startDate, time: "10:00", endTime: "11:00", done: false })}><Plus className="h-4 w-4" />Add cue</Button>}
        </div>
      </div>
      {items.length === 0 ? <Card><EmptyState title="No cues yet" description="Build the event-day timeline: load-in, ceremonies, performances, dinner, pack-down." /></Card> : (
        <div className="space-y-4">{days.map((d) => (
          <Card key={d}>
            <CardHeader title={fmtDate(d, "EEEE, dd MMM yyyy")} description={`${items.filter((i) => i.date === d).length} cues`} />
            <ol className="divide-y divide-line">{items.filter((i) => i.date === d).map((i) => (
              <li key={i.id} className={cn("flex items-start gap-3 px-4 py-3", i.done && "opacity-60")}>
                <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" aria-label={`Done: ${i.title}`} checked={i.done} disabled={!w} onChange={() => toggleRunDone(i.id)} />
                <div className="w-24 shrink-0 text-sm font-semibold tabular-nums text-primary">{i.time}{i.endTime && <span className="font-normal text-muted">–{i.endTime}</span>}</div>
                <div className="min-w-0 flex-1"><p className={cn("text-sm font-medium", i.done && "line-through")}>{i.title}</p><p className="text-xs text-muted">{i.location}{i.ownerId && ` · ${db.users.find((u) => u.id === i.ownerId)?.name}`}{i.vendorId && ` · ${db.vendors.find((v) => v.id === i.vendorId)?.name}`}</p>{i.notes && <p className="mt-0.5 text-xs text-muted">{i.notes}</p>}</div>
                {w && <div className="flex"><Button variant="ghost" size="icon" aria-label={`Edit ${i.title}`} onClick={() => setEdit(i)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" aria-label={`Delete ${i.title}`} onClick={() => deleteRunItem(i.id)}><Trash2 className="h-4 w-4" /></Button></div>}
              </li>))}</ol>
          </Card>))}</div>
      )}
      <FormDialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title={edit?.id ? "Edit cue" : "Add cue"} size="md"
        schema={z.object({ title: z.string().min(2, "Describe the cue"), date: z.string().min(1), time: z.string().min(1), endTime: z.string().optional(), location: z.string().optional(), ownerId: z.string().optional(), vendorId: z.string().optional(), notes: z.string().optional() })}
        fields={[{ name: "title", label: "Cue", required: true, span: 2 }, { name: "date", label: "Date", type: "date", required: true }, { name: "location", label: "Location / area" }, { name: "time", label: "Start", type: "time", required: true }, { name: "endTime", label: "End", type: "time" },
          { name: "ownerId", label: "Owner", type: "select", options: db.users.filter((u) => u.active).map((u) => ({ value: u.id, label: u.name })) }, { name: "vendorId", label: "Vendor", type: "select", options: db.assignments.filter((a) => a.eventId === eventId).map((a) => ({ value: a.vendorId, label: db.vendors.find((v) => v.id === a.vendorId)?.name ?? "" })).filter((o, i, arr) => arr.findIndex((x) => x.value === o.value) === i) },
          { name: "notes", label: "Notes", type: "textarea" }]}
        defaultValues={{ title: edit?.title ?? "", date: edit?.date ?? ev.startDate, time: edit?.time ?? "10:00", endTime: edit?.endTime ?? "", location: edit?.location ?? ev.venue, ownerId: edit?.ownerId ?? "", vendorId: edit?.vendorId ?? "", notes: edit?.notes ?? "" }}
        onSubmit={(v: any) => { const r = saveRunItem({ eventId, id: edit?.id, done: edit?.done ?? false, ...v, endTime: v.endTime ?? "", location: v.location ?? "", notes: v.notes ?? "", ownerId: v.ownerId || undefined, vendorId: v.vendorId || undefined }); if (!r.ok) return r.error; toast.success("Cue saved"); }} />
      {preview.node}
    </>
  );
}

/* ============================ Crew roster ============================ */
export function CrewCard({ eventId }: { eventId: string }) {
  const db = useDB() as unknown as DB;
  const { can } = useCurrentUser();
  const ev = db.events.find((e) => e.id === eventId)!;
  const crew = ev.crew ?? [];
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<CrewAssignment[]>(crew);
  React.useEffect(() => { if (open) setDraft(crew); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const free = db.users.filter((u) => u.active && !draft.some((c) => c.userId === u.id));
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><Users className="h-4 w-4" />Crew roster</span>} description={`${crew.length} staff on this event`} action={can("events.write") && <Button size="sm" variant="ghost" onClick={() => setOpen(true)}><Pencil className="h-3.5 w-3.5" />Edit</Button>} />
      {crew.length === 0 ? <EmptyState title="No crew assigned" /> : <ul className="divide-y divide-line">{crew.map((c) => { const u = db.users.find((x) => x.id === c.userId); return (
        <li key={c.userId} className="flex items-center gap-3 px-4 py-2.5"><Avatar name={u?.name ?? "?"} className="h-8 w-8" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{u?.name}</p><p className="truncate text-xs text-muted">{c.role}{c.notes && ` · ${c.notes}`}</p></div><Badge tone="info" dot={false}>Call {c.callTime}</Badge></li>); })}</ul>}
      <Modal open={open} onOpenChange={setOpen} title="Crew roster" size="lg" footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={() => { setCrew(eventId, draft); toast.success("Crew updated", "New members were notified."); setOpen(false); }}>Save roster</Button></>}>
        <div className="space-y-2">
          {draft.map((c, i) => (
            <div key={c.userId} className="grid grid-cols-2 gap-2 rounded-lg border border-line p-2 sm:grid-cols-[1.2fr_1fr_.7fr_1fr_auto]">
              <p className="col-span-2 flex items-center gap-2 text-sm font-medium sm:col-span-1"><Avatar name={db.users.find((u) => u.id === c.userId)?.name ?? "?"} className="h-6 w-6 text-[9px]" />{db.users.find((u) => u.id === c.userId)?.name}</p>
              <Input aria-label="Role" placeholder="Role" value={c.role} onChange={(e) => setDraft((d) => d.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} />
              <Input aria-label="Call time" type="time" value={c.callTime} onChange={(e) => setDraft((d) => d.map((x, j) => (j === i ? { ...x, callTime: e.target.value } : x)))} />
              <Input aria-label="Notes" placeholder="Notes" value={c.notes} onChange={(e) => setDraft((d) => d.map((x, j) => (j === i ? { ...x, notes: e.target.value } : x)))} />
              <Button variant="ghost" size="icon" aria-label="Remove" onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          {free.length > 0 && <Field label="Add staff"><Select value="" onChange={(e) => e.target.value && setDraft((d) => [...d, { userId: e.target.value, role: "Crew", callTime: ev.startTime || "09:00", notes: "" }])}><option value="">Select staff…</option>{free.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.designation}</option>)}</Select></Field>}
        </div>
      </Modal>
    </Card>
  );
}

/* ============================ Post-event feedback ============================ */
export function FeedbackCard({ eventId }: { eventId: string }) {
  const db = useDB() as unknown as DB;
  const { can } = useCurrentUser();
  const ev = db.events.find((e) => e.id === eventId)!;
  const fb = db.feedback.filter((f) => f.eventId === eventId);
  const answered = fb.find((f) => f.response);
  const [url, setUrl] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const client = db.clients.find((c) => c.id === ev.clientId);

  const create = async () => {
    const r = createFeedbackLink(eventId);
    if (!r.ok) { toast.error(r.error); return; }
    const s = db.settings;
    const payload = { t: "feedback" as const, v: 1 as const, token: r.data.token, eventId, eventTitle: ev.title, dates: ev.startDate === ev.endDate ? fmtDate(ev.startDate) : `${fmtDate(ev.startDate)} – ${fmtDate(ev.endDate)}`, venue: ev.venue, client: client?.name ?? "", company: { name: s.name, accent: (s.docTemplates?.base.accent ?? s.primary).slice(0, 9), phone: s.phone.slice(0, 40) }, expiresAt: r.data.expiresAt, aspects: ["decor", "catering", "coordination", "value"] };
    setUrl(`${appOrigin(s.sharing.publicBaseUrl)}/share/feedback#d=${await encodePayload(payload)}`);
    setOpen(true);
  };
  const msg = `Dear ${client?.name ?? ""}, thank you for choosing ${db.settings.name} for ${ev.title}. We'd love your feedback (1 minute): ${url}`;
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><MessageSquareHeart className="h-4 w-4" />Client feedback</span>} description={ev.status === "Completed" ? "Share a feedback form after the event" : "Available once the event is completed"}
        action={can("events.write") && ev.status === "Completed" && !answered && <Button size="sm" onClick={create}>Get feedback link</Button>} />
      <div className="p-4 text-sm">
        {answered?.response ? (
          <div className="space-y-2">
            <p className="flex items-center gap-1 text-lg font-semibold">{answered.response.overall}<Star className="h-5 w-5 fill-amber text-amber" /><span className="ml-2 text-sm font-normal text-muted">NPS {answered.response.nps}/10 · {answered.response.name} · {fmtDateTime(answered.response.at)}</span></p>
            <div className="flex flex-wrap gap-1.5">{Object.entries(answered.response.ratings).map(([k, v]) => <Badge key={k} tone="neutral" dot={false} className="capitalize">{k} {v}/5</Badge>)}</div>
            {answered.response.liked && <p><strong>Liked:</strong> {answered.response.liked}</p>}
            {answered.response.improve && <p><strong>Improve:</strong> {answered.response.improve}</p>}
            {answered.response.testimonial && <blockquote className="border-l-2 border-primary pl-3 italic text-muted">“{answered.response.testimonial}”{answered.response.allowPublish && <Badge tone="success" className="ml-2 not-italic">OK to publish</Badge>}</blockquote>}
          </div>
        ) : fb.length ? <p className="text-muted">Link sent {fmtDateTime(fb[0].createdAt)} · {new Date(fb[0].expiresAt) < new Date() ? "expired" : `valid until ${fmtDate(fb[0].expiresAt)}`}. Waiting for the client.</p>
          : <p className="text-muted">No feedback requested yet.</p>}
      </div>
      <Modal open={open} onOpenChange={setOpen} title="Feedback link" description="Send it to the client. Their answers come back as a response link." footer={<Button onClick={() => setOpen(false)}>Done</Button>}>
        <div className="space-y-3">
          <div className="flex gap-2"><Input readOnly value={url} aria-label="Feedback link" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} /><Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(url); toast.success("Link copied"); } catch { toast.error("Copy failed"); } }}><Copy className="h-4 w-4" />Copy</Button></div>
          <div className="grid gap-2 sm:grid-cols-3">
            <Button variant="outline" onClick={() => window.open(`https://wa.me/${(client?.phone ?? "").replace(/[^\d]/g, "")}?text=${encodeURIComponent(msg)}`, "_blank", "noopener")}><MessageCircle className="h-4 w-4" />WhatsApp</Button>
            <Button variant="outline" onClick={() => { window.location.href = `mailto:${client?.email ?? ""}?subject=${encodeURIComponent(`How was ${ev.title}?`)}&body=${encodeURIComponent(msg)}`; }}><Mail className="h-4 w-4" />Email</Button>
            <Button variant="outline" onClick={() => window.open(url, "_blank", "noopener")}><ExternalLink className="h-4 w-4" />Preview</Button>
          </div>
          <Alert tone="success"><CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />Link valid for {db.settings.sharing.feedbackValidityDays} days.</Alert>
        </div>
      </Modal>
    </Card>
  );
}
