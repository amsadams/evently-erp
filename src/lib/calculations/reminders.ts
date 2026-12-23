import type { DB, NotificationType, Severity } from "@/types";

/** Reminder rules (pure): which reminders are due right now. The alert engine turns them into notifications. */
export interface DueReminder { key: string; type: NotificationType; severity: Severity; title: string; body: string; link: string }

const MIN = 60_000;
export const REMINDER_OPTIONS: { value: number; label: string }[] = [
  { value: 1440, label: "1 day before" }, { value: 120, label: "2 hours before" }, { value: 60, label: "1 hour before" },
  { value: 30, label: "30 minutes before" }, { value: 15, label: "15 minutes before" }, { value: 5, label: "5 minutes before" }, { value: 0, label: "At the time" },
];
export const reminderLabel = (m: number) => REMINDER_OPTIONS.find((o) => o.value === m)?.label ?? `${m} minutes before`;

const at = (date: string, time: string) => new Date(`${date}T${time || "00:00"}:00`).getTime();

/** The closest reminder already reached. Earlier ones are skipped, so opening the app late gives one reminder, not three. */
function reached(target: number, leads: number[], now: number): number | null {
  const due = leads.filter((m) => now >= target - m * MIN);
  return due.length ? Math.min(...due) : null;
}

export function timeUntil(target: number, now: number): string {
  const m = Math.round((target - now) / MIN);
  if (m <= 0) return "now";
  if (m < 60) return `in ${m} min`;
  if (m < 1440) return `in ${Math.round(m / 60)} h`;
  return "tomorrow";
}

export function dueReminders(db: DB, now = Date.now()): DueReminder[] {
  const out: DueReminder[] = [];
  const r = db.settings.reminders;
  const name = (id?: string) => db.users.find((u) => u.id === id)?.name ?? "unassigned";
  for (const m of db.meetings ?? []) {
    if (m.status !== "Scheduled") continue;
    const start = at(m.date, m.start);
    if (!(start > now)) continue;
    const lead = reached(start, m.reminderMins ?? r.meetingLeadMins, now);
    if (lead === null) continue;
    out.push({
      key: `rem:mt:${m.id}:${m.date}T${m.start}:${lead}`, type: "meeting", severity: lead <= 15 ? "critical" : "warning",
      title: `Meeting ${timeUntil(start, now)}: ${m.title}`, body: `${m.start}–${m.end} · ${m.mode} · ${m.location} · ${m.attendeeIds.map(name).join(", ")}`, link: "/meetings",
    });
  }
  for (const l of db.leads) {
    if (["Won", "Lost"].includes(l.stage) || !l.followUpAt) continue;
    const time = l.followUpTime || r.defaultFollowUpTime;
    const target = at(l.followUpAt, time);
    if (now > target + 12 * 60 * MIN) continue; // after that the overdue alert takes over
    const lead = reached(target, r.followUpLeadMins, now);
    if (lead === null) continue;
    out.push({
      key: `rem:lead:${l.id}:${l.followUpAt}T${time}:${lead}`, type: "task", severity: l.temperature === "Hot" ? "critical" : "warning",
      title: `Follow up ${timeUntil(target, now)}: ${l.name}`, body: `${l.temperature ?? "Warm"} lead · ${time} · ${l.phone || l.email || "no contact saved"} · owner ${name(l.ownerId)}`, link: "/leads",
    });
  }
  return out;
}
