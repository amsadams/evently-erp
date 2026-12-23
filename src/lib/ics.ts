/** Minimal RFC 5545 calendar file for "Add to calendar" (works with Google, Outlook, Apple Calendar). */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const fold = (line: string) => (line.length <= 74 ? line : line.match(/.{1,74}/g)!.join("\r\n "));

export function buildIcs(e: { uid: string; title: string; date: string; start: string; end: string; location?: string; description?: string; organizer?: string; alarmsMin?: number[] }): string {
  const start = new Date(`${e.date}T${e.start}:00`);
  const end = new Date(`${e.date}T${e.end}:00`);
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Evently ERP//Meetings//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${e.uid}@evently-erp`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`, `SUMMARY:${esc(e.title)}`,
    e.location ? `LOCATION:${esc(e.location)}` : "", e.description ? `DESCRIPTION:${esc(e.description)}` : "", e.organizer ? `ORGANIZER;CN=${esc(e.organizer)}:mailto:noreply@evently.demo` : "",
    ...(e.alarmsMin ?? [30]).flatMap((m) => ["BEGIN:VALARM", `TRIGGER:-PT${m}M`, "ACTION:DISPLAY", `DESCRIPTION:${esc(e.title)}`, "END:VALARM"]), "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean);
  return lines.map(fold).join("\r\n");
}

export function downloadText(filename: string, text: string, type = "text/calendar;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
