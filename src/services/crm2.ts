import { addDays } from "date-fns";
import type {
  CatalogueItem, CrewAssignment, DashboardWidgetPref, DB, DocTemplates, EventFeedback, Guest, IncentiveRule, IncentiveStatus, LeadTemperature, Meeting, MeetingMinutes, MeetingStatus,
  PriceList, PriceSource, QuoteClientResponse, RunItem, Venue,
} from "@/types";
import { mutate, useDB } from "@/stores/db";
import { randomHex } from "@/lib/auth/crypto";
import { uid } from "@/lib/utils";
import { docTemplateSchema } from "@/lib/validation/schemas";
import { extendSeed } from "@/mock-data/seed-extra";
import { authorize, logAudit, nextNumber, notify, type D } from "./core";
import { fail, ok, type Result } from "./events";
import { storeDocument } from "./documents";
import { minutesDoc } from "@/lib/documents/builders";

/* ============================ Leads ============================ */
export function setLeadTemperature(id: string, t: LeadTemperature) {
  if (authorize("clients.write")) return;
  mutate((d) => { const l = d.leads.find((x) => x.id === id); if (l && l.temperature !== t) { l.temperature = t; logAudit(d, "Updated", "Lead", id, `Lead ${l.name} marked ${t}`); } });
}
export function assignLeadOwner(id: string, ownerId: string) {
  if (authorize("clients.write")) return;
  mutate((d) => {
    const l = d.leads.find((x) => x.id === id); if (!l) return;
    l.ownerId = ownerId;
    logAudit(d, "Assigned", "Lead", id, `Lead ${l.name} assigned to ${d.users.find((u) => u.id === ownerId)?.name}`);
    notify(d, { type: "assignment", severity: "info", title: `Lead assigned: ${l.name}`, body: `Owner is now ${d.users.find((u) => u.id === ownerId)?.name}.`, link: "/leads" });
  });
}

/* ============================ Incentives ============================ */
export function computeIncentive(rule: IncentiveRule, bookingValue: number): number {
  if (bookingValue < rule.minBookingValue) return 0;
  const raw = rule.basis === "fixed" ? rule.value : Math.round((bookingValue * rule.value) / 100);
  return rule.cap > 0 ? Math.min(raw, rule.cap) : raw;
}
export function matchRule(db: DB, eventTypeId: string, bookingValue: number): IncentiveRule | undefined {
  return db.incentiveRules.filter((r) => r.active && (r.eventTypeIds.length === 0 || r.eventTypeIds.includes(eventTypeId)) && bookingValue >= r.minBookingValue)
    .sort((a, b) => computeIncentive(b, bookingValue) - computeIncentive(a, bookingValue))[0];
}

/** Called when a booking is confirmed: credits the lead owner once per event, and marks the lead Won. */
export function accrueIncentiveInDraft(d: D, eventId: string) {
  const ev = d.events.find((e) => e.id === eventId); if (!ev) return;
  const lead = d.leads.find((l) => l.eventId === eventId) ?? d.leads.find((l) => l.clientId === ev.clientId && l.stage !== "Lost");
  if (lead) { lead.stage = "Won"; lead.convertedAt ??= new Date().toISOString(); lead.eventId ??= eventId; }
  if (!lead?.ownerId || d.incentives.some((i) => i.eventId === eventId)) return;
  const so = d.salesOrders.find((s) => s.eventId === eventId);
  const value = so?.total ?? 0;
  const rule = matchRule(d as unknown as DB, ev.typeId, value);
  if (!rule) return;
  const amount = computeIncentive(rule, value);
  if (amount <= 0) return;
  const id = uid("inc");
  d.incentives.unshift({ id, ref: nextNumber(d, "incentive"), userId: lead.ownerId, leadId: lead.id, eventId, ruleId: rule.id, bookingValue: value, amount, status: "Pending", createdAt: new Date().toISOString(), note: `Auto: ${rule.name}` });
  logAudit(d, "Accrued", "Incentive", id, `Incentive accrued for ${d.users.find((u) => u.id === lead.ownerId)?.name} on ${ev.ref}`, eventId);
  notify(d, { type: "assignment", severity: "success", title: "Incentive earned", body: `${d.users.find((u) => u.id === lead.ownerId)?.name} converted ${lead.name} (${ev.ref}). Pending approval.`, link: "/incentives", dedupeKey: `inc:${eventId}` });
}

export function setIncentiveStatus(id: string, status: IncentiveStatus, note = ""): Result {
  const denied = authorize("incentives.manage"); if (denied) return fail(denied);
  let err = "";
  mutate((d) => {
    const e = d.incentives.find((x) => x.id === id); if (!e) { err = "Not found"; return; }
    if (status === "Paid" && e.status !== "Approved") { err = "Approve the incentive before marking it paid."; return; }
    if (e.userId === d.currentUserId && status !== "Pending") { err = "You can't approve or pay your own incentive (maker-checker)."; return; }
    e.status = status; e.note = note || e.note;
    if (status === "Approved" || status === "Rejected") { e.decidedBy = d.currentUserId; e.decidedAt = new Date().toISOString(); }
    if (status === "Paid") e.paidAt = new Date().toISOString();
    logAudit(d, status, "Incentive", id, `Incentive ${e.ref} marked ${status}`, e.eventId);
  });
  return err ? fail(err) : ok(undefined);
}

export function addManualIncentive(input: { userId: string; eventId: string; amount: number; note: string }): Result {
  const denied = authorize("incentives.manage"); if (denied) return fail(denied);
  if (input.amount <= 0) return fail("Enter an amount.");
  mutate((d) => {
    const id = uid("inc");
    d.incentives.unshift({ id, ref: nextNumber(d, "incentive"), userId: input.userId, eventId: input.eventId, ruleId: "manual", bookingValue: d.salesOrders.find((s) => s.eventId === input.eventId)?.total ?? 0, amount: input.amount, status: "Pending", createdAt: new Date().toISOString(), note: input.note || "Manual adjustment" });
    logAudit(d, "Created", "Incentive", id, "Manual incentive entry", input.eventId);
  });
  return ok(undefined);
}

export function saveIncentiveRule(rule: Partial<IncentiveRule> & { name: string }): Result {
  const denied = authorize("incentives.manage"); if (denied) return fail(denied);
  mutate((d) => {
    if (rule.id) { const r = d.incentiveRules.find((x) => x.id === rule.id); if (r) Object.assign(r, rule); }
    else d.incentiveRules.push({ active: true, eventTypeIds: [], basis: "fixed", value: 0, minBookingValue: 0, cap: 0, trigger: "booking", ...rule, id: uid("ir") } as IncentiveRule);
    logAudit(d, "Saved", "Incentive rule", rule.id ?? "new", `Rule "${rule.name}" saved`);
  });
  return ok(undefined);
}

/* ============================ Meetings ============================ */
export function meetingConflicts(db: DB, m: Pick<Meeting, "id" | "date" | "start" | "end" | "attendeeIds">): string[] {
  const out: string[] = [];
  for (const o of db.meetings) {
    if (o.id === m.id || o.date !== m.date || o.status === "Cancelled") continue;
    if (o.start < m.end && m.start < o.end) {
      const who = o.attendeeIds.filter((a) => m.attendeeIds.includes(a)).map((a) => db.users.find((u) => u.id === a)?.name);
      if (who.length) out.push(`${who.join(", ")} already in “${o.title}” ${o.start}–${o.end}`);
    }
  }
  return out;
}

export function saveMeeting(input: Omit<Meeting, "id" | "createdAt" | "createdBy" | "status" | "outcome" | "minutes"> & { id?: string; status?: MeetingStatus }): Result<{ id: string; warnings: string[] }> {
  const denied = authorize("clients.write"); if (denied) return fail(denied);
  if (!input.title.trim()) return fail("Give the meeting a title.");
  if (input.end <= input.start) return fail("End time must be after the start time.");
  if (!input.attendeeIds.length) return fail("Add at least one staff attendee.");
  const warnings = meetingConflicts(useDB.getState() as unknown as DB, { id: input.id ?? "", date: input.date, start: input.start, end: input.end, attendeeIds: input.attendeeIds });
  let id = input.id ?? "";
  mutate((d) => {
    if (input.id) { const m = d.meetings.find((x) => x.id === input.id); if (m) Object.assign(m, input); logAudit(d, "Updated", "Meeting", input.id, `Meeting “${input.title}” updated`, input.eventId); }
    else {
      id = uid("mt");
      d.meetings.unshift({ ...input, id, status: input.status ?? "Scheduled", outcome: "", minutes: "", createdAt: new Date().toISOString(), createdBy: d.currentUserId });
      logAudit(d, "Scheduled", "Meeting", id, `Meeting “${input.title}” on ${input.date} ${input.start}`, input.eventId);
      for (const a of input.attendeeIds) if (a !== d.currentUserId) notify(d, { type: "meeting", severity: "info", title: `Meeting scheduled: ${input.title}`, body: `${input.date} ${input.start}–${input.end} · ${input.location}`, link: "/meetings", dedupeKey: `mt:${id}:${a}` });
    }
  });
  return ok({ id, warnings });
}

export function completeMeeting(id: string, input: { status: MeetingStatus; outcome: string; minutes: string; followUpAt?: string }): Result {
  const denied = authorize("clients.write"); if (denied) return fail(denied);
  if (input.status === "Scheduled") return fail("Choose a result.");
  mutate((d) => {
    const m = d.meetings.find((x) => x.id === id); if (!m) return;
    Object.assign(m, input);
    if (input.followUpAt) d.tasks.unshift({ id: uid("t"), title: `Follow-up: ${m.title}`, description: input.outcome, status: "To Do", priority: "Medium", assigneeId: m.attendeeIds[0] ?? d.currentUserId, eventId: m.eventId, due: input.followUpAt, dependsOn: [], checklist: [], comments: [], attachments: [], history: [{ at: new Date().toISOString(), text: "Created from meeting outcome" }], kind: "followup", createdAt: new Date().toISOString() });
    if (m.clientId && input.minutes) d.communications.unshift({ id: uid("cm"), clientId: m.clientId, kind: "meeting", summary: m.title, minutes: input.minutes, at: new Date().toISOString(), byUserId: d.currentUserId, followUpAt: input.followUpAt });
    logAudit(d, input.status, "Meeting", id, `Meeting “${m.title}” marked ${input.status}`, m.eventId);
  });
  return ok(undefined);
}

/** Saves structured minutes: agreed actions become assigned tasks, and each save issues a new version of the minutes document. */
export function saveMinutes(meetingId: string, input: Omit<MeetingMinutes, "version" | "updatedAt" | "updatedBy">): Result<{ documentId: string; newTasks: number }> {
  const denied = authorize("clients.write"); if (denied) return fail(denied);
  const decisions = input.decisions.map((x) => x.trim()).filter(Boolean);
  const actions = input.actions.filter((a) => a.text.trim());
  if (!input.discussion.trim() && !decisions.length && !actions.length) return fail("Write the discussion, a decision or an action first.");
  if (!input.presentIds.length) return fail("Tick at least one staff member who attended.");
  let err = ""; let documentId = ""; let newTasks = 0;
  mutate((d) => {
    const m = d.meetings.find((x) => x.id === meetingId); if (!m) { err = "Meeting not found."; return; }
    if (m.status === "Cancelled") { err = "This meeting was cancelled."; return; }
    const now = new Date().toISOString();
    for (const a of actions) {
      const task = d.tasks.find((t) => t.id === a.taskId);
      if (task) { task.title = a.text.trim(); task.assigneeId = a.ownerId; task.due = a.due; continue; }
      a.taskId = uid("t"); newTasks++;
      d.tasks.unshift({ id: a.taskId, title: a.text.trim(), description: `Agreed in “${m.title}” on ${m.date}`, status: "To Do", priority: "Medium", assigneeId: a.ownerId, eventId: m.eventId, due: a.due, reminderDays: 1, dependsOn: [], checklist: [], comments: [], attachments: [], history: [{ at: now, text: "Created from meeting minutes" }], kind: "followup", createdAt: now });
      if (a.ownerId !== d.currentUserId) notify(d, { type: "assignment", severity: "info", title: `Action from meeting: ${a.text.trim()}`, body: `${m.title}${a.due ? ` · due ${a.due}` : ""}`, link: "/tasks", dedupeKey: `mom:${a.taskId}` });
    }
    const version = (m.record?.version ?? 0) + 1;
    m.record = { presentIds: input.presentIds, guests: input.guests.trim(), discussion: input.discussion.trim(), decisions, actions, version, updatedAt: now, updatedBy: d.currentUserId };
    m.minutes = [m.record.discussion, decisions.length ? `Decisions: ${decisions.join("; ")}` : ""].filter(Boolean).join("\n");
    m.outcome ||= decisions[0] ?? m.record.discussion.slice(0, 140) ?? "";
    m.status = "Completed";
    if (m.clientId) {
      const prior = d.communications.find((c) => c.id === `cm-${m.id}`);
      if (prior) prior.minutes = m.minutes;
      else d.communications.unshift({ id: `cm-${m.id}`, clientId: m.clientId, kind: "meeting", summary: m.title, minutes: m.minutes, at: now, byUserId: d.currentUserId });
    }
    const party = d.clients.find((c) => c.id === m.clientId)?.name ?? d.leads.find((l) => l.id === m.leadId)?.name ?? "Internal";
    documentId = storeDocument(d, "Meeting Minutes", m.id, minutesDoc(d as unknown as DB, m as Meeting), m.eventId, party).id;
    logAudit(d, "Recorded", "Meeting", m.id, `Minutes v${version} saved for “${m.title}”`, m.eventId);
  });
  return err ? fail(err) : ok({ documentId, newTasks });
}

/* ============================ Price lists ============================ */
export function priceFor(db: DB, priceListId: string | undefined, item: CatalogueItem): { rate: number; source: PriceSource; listName: string } {
  const pl = db.priceLists.find((p) => p.id === priceListId && p.active) ?? db.priceLists.find((p) => p.kind === "standard");
  if (!pl) return { rate: item.rate, source: "standard", listName: "Catalogue" };
  const o = pl.overrides.find((x) => x.catalogueItemId === item.id);
  if (o) return { rate: o.rate, source: "custom", listName: pl.name };
  const rate = Math.round(item.rate * (1 + pl.adjustmentPct / 100));
  return { rate, source: pl.kind === "standard" && pl.adjustmentPct === 0 ? "standard" : pl.kind === "custom" ? "custom" : "special", listName: pl.name };
}

export function savePriceList(pl: Partial<PriceList> & { name: string }): Result {
  const denied = authorize("settings.manage"); if (denied) return fail(denied);
  if (pl.adjustmentPct !== undefined && (pl.adjustmentPct < -90 || pl.adjustmentPct > 200)) return fail("Adjustment must be between -90% and +200%.");
  mutate((d) => {
    if (pl.id) { const x = d.priceLists.find((p) => p.id === pl.id); if (x) Object.assign(x, pl); }
    else d.priceLists.push({ kind: "special", description: "", adjustmentPct: 0, overrides: [], active: true, ...pl, id: uid("pl") } as PriceList);
    logAudit(d, "Saved", "Price list", pl.id ?? "new", `Price list “${pl.name}” saved`);
  });
  return ok(undefined);
}

export function setClientPriceList(clientId: string, priceListId: string) {
  if (authorize("clients.write")) return;
  mutate((d) => { const c = d.clients.find((x) => x.id === clientId); if (c) { c.priceListId = priceListId; logAudit(d, "Updated", "Client", clientId, `Price list set to ${d.priceLists.find((p) => p.id === priceListId)?.name}`); } });
}

/* ============================ Venues ============================ */
export function saveVenue(v: Partial<Venue> & { name: string }): Result {
  const denied = authorize("events.write"); if (denied) return fail(denied);
  mutate((d) => {
    if (v.id) { const x = d.venues.find((y) => y.id === v.id); if (x) Object.assign(x, v); }
    else d.venues.push({ city: "", address: "", capacity: 0, contactName: "", phone: "", email: "", halls: [], rate: 0, notes: "", active: true, ...v, id: uid("vn") } as Venue);
    logAudit(d, "Saved", "Venue", v.id ?? "new", `Venue “${v.name}” saved`);
  });
  return ok(undefined);
}

/* ============================ Guests, run of show, crew ============================ */
export function saveGuest(g: Omit<Guest, "id"> & { id?: string }): Result {
  const denied = authorize("events.write"); if (denied) return fail(denied);
  if (!g.name.trim()) return fail("Guest name is required.");
  mutate((d) => {
    if (g.id) { const x = d.guests.find((y) => y.id === g.id); if (x) Object.assign(x, g); }
    else d.guests.push({ ...g, id: uid("g") });
  });
  return ok(undefined);
}
export function deleteGuest(id: string) { if (authorize("events.write")) return; mutate((d) => { d.guests = d.guests.filter((g) => g.id !== id); }); }
export function setRsvp(id: string, rsvp: Guest["rsvp"]) { if (authorize("events.write")) return; mutate((d) => { const g = d.guests.find((x) => x.id === id); if (g) g.rsvp = rsvp; }); }
/** Bulk import from pasted lines: "Name, phone, side, pax". */
export function importGuests(eventId: string, text: string): Result<number> {
  const denied = authorize("events.write"); if (denied) return fail(denied);
  const rows = text.split(/\r?\n/).map((l) => l.split(/[,\t]/).map((x) => x.trim())).filter((r) => r[0]);
  if (!rows.length) return fail("Paste at least one line: Name, phone, side, pax");
  mutate((d) => {
    for (const r of rows) d.guests.push({ id: uid("g"), eventId, name: r[0].slice(0, 80), phone: r[1] ?? "", email: "", side: r[2] || "Host", group: "", rsvp: "Pending", pax: Math.max(1, Math.min(20, Number(r[3]) || 1)), dietary: "", table: "", accommodation: "", notes: "" });
    logAudit(d, "Imported", "Guests", eventId, `${rows.length} guests imported`, eventId);
  });
  return ok(rows.length);
}

export function saveRunItem(r: Omit<RunItem, "id"> & { id?: string }): Result {
  const denied = authorize("events.write"); if (denied) return fail(denied);
  if (!r.title.trim()) return fail("Give the cue a title.");
  if (r.endTime && r.endTime < r.time && r.endTime !== "00:00") return fail("End time must be after the start time (use 00:00–05:59 only for past-midnight cues on the next date).");
  mutate((d) => {
    if (r.id) { const x = d.runOfShow.find((y) => y.id === r.id); if (x) Object.assign(x, r); }
    else d.runOfShow.push({ ...r, id: uid("rs") });
  });
  return ok(undefined);
}
export function deleteRunItem(id: string) { if (authorize("events.write")) return; mutate((d) => { d.runOfShow = d.runOfShow.filter((x) => x.id !== id); }); }
export function toggleRunDone(id: string) { if (authorize("events.write")) return; mutate((d) => { const x = d.runOfShow.find((y) => y.id === id); if (x) x.done = !x.done; }); }

export function setCrew(eventId: string, crew: CrewAssignment[]) {
  if (authorize("events.write")) return;
  mutate((d) => {
    const e = d.events.find((x) => x.id === eventId); if (!e) return;
    const added = crew.filter((c) => !e.crew?.some((x) => x.userId === c.userId));
    e.crew = crew;
    for (const c of added) notify(d, { type: "assignment", severity: "info", title: `Added to crew: ${e.ref}`, body: `${d.users.find((u) => u.id === c.userId)?.name} · ${c.role} · call ${c.callTime}`, link: `/events/${eventId}` });
    logAudit(d, "Updated", "Event", eventId, `Crew roster updated (${crew.length})`, eventId);
  });
}

/* ============================ Share links: quotes & feedback ============================ */
const days = (n: number) => addDays(new Date(), n).toISOString();

export function createQuoteShare(quoteId: string): Result<{ token: string; expiresAt: string }> {
  const denied = authorize("quotes.write"); if (denied) return fail(denied);
  let err = ""; let out = { token: "", expiresAt: "" };
  mutate((d) => {
    const q = d.quotations.find((x) => x.id === quoteId); if (!q) { err = "Not found"; return; }
    if (!q.reviewApproved && !["Sent", "Approved"].includes(q.status)) { err = "Approve the quotation internally before sharing it with the client."; return; }
    if (q.status === "Converted") { err = "This quotation is already converted to a booking."; return; }
    const reuse = q.share && !q.share.revoked && q.share.version === q.version && new Date(q.share.expiresAt) > new Date();
    if (!reuse) q.share = { token: randomHex(16), version: q.version, createdAt: new Date().toISOString(), expiresAt: days(d.settings.sharing.quoteValidityDays) };
    if (q.status === "Draft" || q.status === "Internal Review") { q.status = "Sent"; q.sentAt = new Date().toISOString(); }
    out = { token: q.share!.token, expiresAt: q.share!.expiresAt };
    logAudit(d, "Shared", "Quotation", quoteId, `Web link ${reuse ? "re-shared" : "created"} for ${q.ref} v${q.version}`, q.eventId);
  });
  return err ? fail(err) : ok(out);
}
export function revokeQuoteShare(quoteId: string) {
  if (authorize("quotes.write")) return;
  mutate((d) => { const q = d.quotations.find((x) => x.id === quoteId); if (q?.share) { q.share.revoked = true; logAudit(d, "Revoked", "Quotation", quoteId, `Web link revoked for ${q.ref}`, q.eventId); } });
}

/** Applies a client's response coming from the public quote page. Verifies token, version, expiry and revocation. */
export function applyQuoteResponse(input: { token: string; quoteId: string; version: number; decision: QuoteClientResponse["decision"]; name: string; remarks: string; lineRemarks: { lineId: string; remark: string }[]; at: string }, via: "link" | "imported"): Result<string> {
  if (via === "imported") { const denied = authorize("quotes.write"); if (denied) return fail(denied); }
  let err = ""; let ref = "";
  mutate((d) => {
    const q = d.quotations.find((x) => x.id === input.quoteId);
    if (!q || !q.share || q.share.token !== input.token) { err = "This response doesn't match any quotation link issued from this workspace."; return; }
    if (q.share.revoked) { err = "The link for this quotation was revoked; the response was not applied."; return; }
    if (q.version !== input.version) { err = `The client responded to version ${input.version}, but the quotation is now version ${q.version}. Share the latest link.`; return; }
    if (q.clientResponse && q.clientResponse.version === input.version && q.clientResponse.at === input.at) { err = "This response was already recorded."; return; }
    q.clientResponse = { decision: input.decision, name: input.name.slice(0, 80), remarks: input.remarks.slice(0, 2000), lineRemarks: input.lineRemarks.slice(0, 200).map((l) => ({ lineId: l.lineId, remark: l.remark.slice(0, 500) })), at: input.at, via, version: input.version };
    if (input.decision === "Accepted" && q.status === "Sent") { q.status = "Approved"; q.decidedAt = input.at; }
    if (input.decision === "Rejected" && q.status === "Sent") { q.status = "Rejected"; q.decidedAt = input.at; }
    ref = q.ref;
    logAudit(d, "Client response", "Quotation", q.id, `${input.name} ${input.decision.toLowerCase()} ${q.ref} via web link`, q.eventId);
    notify(d, { type: "quotation", severity: input.decision === "Accepted" ? "success" : "warning", title: `Client ${input.decision.toLowerCase()}: ${q.ref}`, body: input.remarks ? `“${input.remarks.slice(0, 120)}”` : `Response from ${input.name}.`, link: `/quotations/${q.id}`, dedupeKey: `qr:${q.id}:${input.at}` });
  });
  return err ? fail(err) : ok(ref);
}

export function createFeedbackLink(eventId: string): Result<EventFeedback> {
  const denied = authorize("events.write"); if (denied) return fail(denied);
  let out: EventFeedback | undefined; let err = "";
  mutate((d) => {
    const e = d.events.find((x) => x.id === eventId); if (!e) { err = "Not found"; return; }
    if (e.status !== "Completed") { err = "Feedback links are available once the event is completed."; return; }
    const existing = d.feedback.find((f) => f.eventId === eventId && !f.response && new Date(f.expiresAt) > new Date());
    if (existing) { out = JSON.parse(JSON.stringify(existing)); return; }
    const f: EventFeedback = { id: uid("fb"), eventId, token: randomHex(16), createdAt: new Date().toISOString(), expiresAt: days(d.settings.sharing.feedbackValidityDays) };
    d.feedback.unshift(f); out = f;
    logAudit(d, "Shared", "Feedback", f.id, `Feedback link created for ${e.ref}`, eventId);
  });
  return err ? fail(err) : ok(out!);
}

export function applyFeedbackResponse(input: { token: string; eventId: string } & Omit<NonNullable<EventFeedback["response"]>, "via">, via: "link" | "imported"): Result<string> {
  if (via === "imported") { const denied = authorize("events.write"); if (denied) return fail(denied); }
  let err = ""; let title = "";
  mutate((d) => {
    const f = d.feedback.find((x) => x.token === input.token && x.eventId === input.eventId);
    if (!f) { err = "This feedback doesn't match any link issued from this workspace."; return; }
    if (f.response) { err = "Feedback for this link was already recorded."; return; }
    if (new Date(f.expiresAt) < new Date(input.at)) { err = "The feedback link had expired when the response was submitted."; return; }
    const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));
    f.response = {
      name: input.name.slice(0, 80), overall: clamp(input.overall, 1, 5), nps: clamp(input.nps, 0, 10),
      ratings: Object.fromEntries(Object.entries(input.ratings).slice(0, 10).map(([k, v]) => [k.slice(0, 30), clamp(v, 1, 5)])),
      liked: input.liked.slice(0, 2000), improve: input.improve.slice(0, 2000), testimonial: input.testimonial.slice(0, 1000), allowPublish: !!input.allowPublish, at: input.at, via,
    };
    const e = d.events.find((x) => x.id === f.eventId); title = e?.title ?? "";
    logAudit(d, "Feedback", "Event", f.eventId, `Client feedback received (${f.response.overall}/5)`, f.eventId);
    notify(d, { type: "feedback", severity: f.response.overall >= 4 ? "success" : "warning", title: `Feedback: ${e?.ref} rated ${f.response.overall}/5`, body: f.response.liked || f.response.improve || "New feedback", link: `/events/${f.eventId}`, dedupeKey: `fbr:${f.id}` });
  });
  return err ? fail(err) : ok(title);
}

/* ============================ Preferences, documents, backup ============================ */
export function saveDashboardLayout(userId: string, prefs: DashboardWidgetPref[]) {
  mutate((d) => { d.dashboardLayouts[userId] = prefs; });
}

export function saveDocTemplates(t: DocTemplates): Result {
  const denied = authorize("settings.manage"); if (denied) return fail(denied);
  const checks = [docTemplateSchema.safeParse(t.base), ...Object.values(t.overrides).map((o) => docTemplateSchema.partial().safeParse(o ?? {}))];
  const bad = checks.find((c) => !c.success);
  if (bad?.error) return fail(bad.error.issues[0].message);
  mutate((d) => { d.settings.docTemplates = t; logAudit(d, "Updated", "Settings", "documents", "Document designer settings updated"); });
  return ok(undefined);
}

export const BACKUP_FORMAT = "evently-erp-backup";
export function exportBackup(): Blob | null {
  if (authorize("settings.manage")) return null;
  const s = useDB.getState() as unknown as Record<string, unknown>;
  const { hydrated: _h, ...data } = s; void _h;
  const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v !== "function"));
  return new Blob([JSON.stringify({ format: BACKUP_FORMAT, version: 3, exportedAt: new Date().toISOString(), data: clean }, null, 2)], { type: "application/json" });
}

export function importBackup(json: string): Result<number> {
  const denied = authorize("settings.manage"); if (denied) return fail(denied);
  let parsed: { format?: string; data?: Record<string, unknown> };
  try { parsed = JSON.parse(json); } catch { return fail("The file isn't valid JSON."); }
  if (parsed.format !== BACKUP_FORMAT || !parsed.data || typeof parsed.data !== "object") return fail("This isn't an Evently backup file.");
  const required = ["settings", "users", "roles", "events", "clients", "quotations", "invoices", "payments"];
  const missing = required.filter((k) => !Array.isArray(parsed.data![k]) && k !== "settings");
  if (missing.length || typeof parsed.data.settings !== "object") return fail(`Backup is incomplete (missing: ${missing.join(", ") || "settings"}).`);
  const keep = useDB.getState().currentUserId;
  const upgraded = extendSeed(JSON.parse(JSON.stringify(parsed.data)) as DB);
  useDB.setState((s) => ({ ...s, ...(upgraded as object), hydrated: true, currentUserId: keep }));
  mutate((d) => { logAudit(d, "Restored", "Data", "backup", "Data restored from a backup file"); });
  return ok(Object.keys(parsed.data).length);
}
