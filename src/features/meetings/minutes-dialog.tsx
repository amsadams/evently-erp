"use client";
import * as React from "react";
import { FileText, MessageCircle, Plus, Trash2 } from "lucide-react";
import { useDB } from "@/stores/db";
import { saveMinutes } from "@/services/crm2";
import { minutesDoc } from "@/lib/documents/builders";
import { fmtDate, fmtDateTime } from "@/lib/formatting";
import { uid, cn } from "@/lib/utils";
import { Modal, toast } from "@/components/ui/overlays";
import { Alert, Avatar, Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import type { DB, DocSnapshot, Meeting, MinutesAction } from "@/types";

type Draft = { presentIds: string[]; guests: string; discussion: string; decisions: string[]; actions: MinutesAction[] };

/** Writes or edits the minutes of a meeting. Actions become tasks; each save issues a new PDF version. */
export function MinutesDialog({ meeting, readOnly, onClose, onPreview }: { meeting: Meeting; readOnly?: boolean; onClose: () => void; onPreview: (s: DocSnapshot) => void }) {
  const db = useDB() as unknown as DB;
  const party = db.clients.find((c) => c.id === meeting.clientId) ?? db.leads.find((l) => l.id === meeting.leadId);
  const [f, setF] = React.useState<Draft>(() => {
    const r = meeting.record;
    return {
      presentIds: r?.presentIds ?? meeting.attendeeIds, guests: r?.guests ?? party?.name ?? "", discussion: r?.discussion ?? meeting.minutes ?? "",
      decisions: r?.decisions.length ? [...r.decisions] : [""], actions: (r?.actions ?? []).map((a) => ({ ...a })),
    };
  });
  const [err, setErr] = React.useState("");
  const set = (p: Partial<Draft>) => setF((x) => ({ ...x, ...p }));
  const setAction = (id: string, p: Partial<MinutesAction>) => set({ actions: f.actions.map((a) => (a.id === id ? { ...a, ...p } : a)) });
  const user = (id: string) => db.users.find((u) => u.id === id)?.name ?? "—";

  const save = () => {
    const r = saveMinutes(meeting.id, f);
    if (!r.ok) { setErr(r.error); return; }
    toast.success("Minutes saved", r.data.newTasks ? `${r.data.newTasks} action${r.data.newTasks > 1 ? "s" : ""} added to Tasks.` : "Stored in Documents.");
    onClose();
  };
  const share = () => {
    const r = meeting.record; if (!r) return;
    const text = [
      `Minutes: ${meeting.title}`, fmtDate(meeting.date, "EEE dd MMM yyyy"), r.discussion && `\n${r.discussion}`,
      r.decisions.length ? `\nDecisions:\n${r.decisions.map((d) => `• ${d}`).join("\n")}` : "",
      r.actions.length ? `\nActions:\n${r.actions.map((a) => `• ${a.text} (${user(a.ownerId)}${a.due ? `, by ${fmtDate(a.due)}` : ""})`).join("\n")}` : "",
    ].filter(Boolean).join("\n");
    window.open(`https://wa.me/${(party?.phone ?? "").replace(/[^\d]/g, "")}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} size="lg" title="Meeting minutes" description={`${meeting.title}, ${fmtDate(meeting.date)} ${meeting.start}–${meeting.end}`}
      footer={<>
        {meeting.record && <Button variant="outline" onClick={share}><MessageCircle className="h-4 w-4" />WhatsApp</Button>}
        {meeting.record && <Button variant="outline" onClick={() => { onClose(); onPreview(minutesDoc(db, meeting)); }}><FileText className="h-4 w-4" />PDF</Button>}
        {!readOnly && <Button onClick={save}>Save minutes</Button>}
      </>}>
      <fieldset disabled={readOnly} className="space-y-5">
        {err && <Alert tone="danger">{err}</Alert>}
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted">Staff who attended</p>
          <div className="flex flex-wrap gap-2">{db.users.filter((u) => u.active || f.presentIds.includes(u.id)).map((u) => {
            const on = f.presentIds.includes(u.id);
            return <button key={u.id} type="button" aria-pressed={on} onClick={() => set({ presentIds: on ? f.presentIds.filter((x) => x !== u.id) : [...f.presentIds, u.id] })} className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", on ? "border-primary bg-primary-soft text-primary" : "border-line text-muted hover:bg-subtle")}><Avatar name={u.name} className="h-5 w-5 text-[8px]" />{u.name}</button>;
          })}</div>
        </div>
        <Field label="Client side" hint="Separate names with commas"><Input value={f.guests} maxLength={400} onChange={(e) => set({ guests: e.target.value })} /></Field>
        {meeting.agenda && <p className="rounded-lg bg-canvas p-3 text-sm"><span className="text-muted">Agenda: </span>{meeting.agenda}</p>}
        <Field label="Discussion"><Textarea className="min-h-32" maxLength={6000} value={f.discussion} onChange={(e) => set({ discussion: e.target.value })} placeholder="What was discussed, point by point" /></Field>

        <section>
          <h4 className="mb-2 text-sm font-semibold">Decisions</h4>
          <ul className="space-y-2">{f.decisions.map((d, i) => (
            <li key={i} className="flex gap-2">
              <Input aria-label={`Decision ${i + 1}`} maxLength={300} value={d} onChange={(e) => set({ decisions: f.decisions.map((x, k) => (k === i ? e.target.value : x)) })} />
              <Button variant="ghost" size="icon" aria-label={`Remove decision ${i + 1}`} onClick={() => set({ decisions: f.decisions.filter((_, k) => k !== i) })}><Trash2 className="h-4 w-4" /></Button>
            </li>))}</ul>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => set({ decisions: [...f.decisions, ""] })}><Plus className="h-3.5 w-3.5" />Add decision</Button>
        </section>

        <section>
          <h4 className="text-sm font-semibold">Actions</h4>
          <p className="mb-2 text-xs text-muted">Each action becomes a task for its owner, with a reminder a day before it is due.</p>
          <ul className="space-y-2">{f.actions.map((a, i) => (
            <li key={a.id} className="grid grid-cols-2 gap-2 rounded-lg border border-line p-2 sm:grid-cols-[1fr_9rem_9.5rem_auto] sm:border-0 sm:p-0">
              <Input aria-label={`Action ${i + 1}`} maxLength={200} className="col-span-2 sm:col-span-1" placeholder="What needs doing" value={a.text} onChange={(e) => setAction(a.id, { text: e.target.value })} />
              <Select aria-label={`Owner of action ${i + 1}`} value={a.ownerId} onChange={(e) => setAction(a.id, { ownerId: e.target.value })}>{db.users.filter((u) => u.active || u.id === a.ownerId).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
              <Input aria-label={`Due date of action ${i + 1}`} type="date" value={a.due ?? ""} onChange={(e) => setAction(a.id, { due: e.target.value || undefined })} />
              <Button variant="ghost" size="icon" className="max-sm:col-span-2 max-sm:w-full" aria-label={`Remove action ${i + 1}`} onClick={() => set({ actions: f.actions.filter((x) => x.id !== a.id) })}><Trash2 className="h-4 w-4" /></Button>
            </li>))}</ul>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => set({ actions: [...f.actions, { id: uid("ma"), text: "", ownerId: f.presentIds[0] ?? db.users[0].id }] })}><Plus className="h-3.5 w-3.5" />Add action</Button>
        </section>
        {meeting.record && <p className="text-xs text-muted">Version {meeting.record.version}, saved by {user(meeting.record.updatedBy)} on {fmtDateTime(meeting.record.updatedAt)}. Removing an action here keeps its task.</p>}
      </fieldset>
    </Modal>
  );
}
