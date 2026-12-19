import { differenceInMinutes, parseISO } from "date-fns";
import type { AttendanceRecord, AttendanceStatus, OfficeLocation, Punch } from "@/types";
import { mutate, useDB } from "@/stores/db";
import { todayISO } from "@/lib/formatting";
import { uid } from "@/lib/utils";
import { authorize, logAudit, notify } from "./core";
import { fail, ok, type Result } from "./events";

export interface GeoFix { lat: number; lng: number; accuracy: number }
export type GeoResult = { ok: true; fix: GeoFix } | { ok: false; reason: "denied" | "unavailable"; message: string };

/** Great-circle distance in metres. */
export function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000, rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export function nearestOffice(fix: { lat: number; lng: number }, offices: OfficeLocation[]) {
  let best: { office: OfficeLocation; distance: number } | null = null;
  for (const o of offices) { const dist = haversine(fix, o); if (!best || dist < best.distance) best = { office: o, distance: dist }; }
  return best;
}

/** Asks the browser for the current position (requires HTTPS or localhost and the user's permission). */
export function getPosition(timeoutMs = 15000): Promise<GeoResult> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) { resolve({ ok: false, reason: "unavailable", message: "This device or browser does not provide location." }); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ ok: true, fix: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) } }),
      (e) => resolve({ ok: false, reason: e.code === e.PERMISSION_DENIED ? "denied" : "unavailable", message: e.code === e.PERMISSION_DENIED ? "Location permission was denied. Allow location for this site to mark attendance." : "Couldn't get a location fix. Move near a window or try again." }),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    );
  });
}

function buildPunch(geo: GeoResult, offices: OfficeLocation[], siteName?: string, note?: string): Punch {
  const at = new Date().toISOString();
  if (!geo.ok) return { at, source: geo.reason, note };
  const near = nearestOffice(geo.fix, offices);
  const within = !!near && near.distance <= near.office.radiusM + Math.min(geo.fix.accuracy, 100);
  return { at, lat: +geo.fix.lat.toFixed(6), lng: +geo.fix.lng.toFixed(6), accuracy: geo.fix.accuracy, source: "gps", withinGeofence: within, distanceM: near?.distance, siteName: within ? near!.office.name : siteName || "Off-site", note };
}

export const todaysRecord = (userId: string) => useDB.getState().attendance.find((a) => a.userId === userId && a.date === todayISO());

export function checkIn(geo: GeoResult, opts: { siteName?: string; note?: string } = {}): Result<AttendanceRecord> {
  const db = useDB.getState();
  const cfg = db.settings.attendance;
  const userId = db.currentUserId;
  if (todaysRecord(userId)?.checkIn) return fail("You have already checked in today.");
  if (cfg.requireLocation && !geo.ok) return fail(geo.message);
  const punch = buildPunch(geo, cfg.offices, opts.siteName, opts.note);
  if (punch.source === "gps" && !punch.withinGeofence && !opts.siteName?.trim()) return fail("You're outside every office geofence. Enter the site / venue you are working from.");
  const [h, m] = cfg.workStart.split(":").map(Number);
  const start = new Date(); start.setHours(h, m + cfg.graceMinutes, 0, 0);
  const late = new Date(punch.at) > start;
  const status: AttendanceStatus = punch.source === "gps" && !punch.withinGeofence ? "On site" : late ? "Late" : "Present";
  let rec: AttendanceRecord | undefined;
  mutate((d) => {
    const existing = d.attendance.find((a) => a.userId === userId && a.date === todayISO());
    if (existing) { existing.checkIn = punch; existing.status = status; existing.note = opts.note ?? existing.note; rec = JSON.parse(JSON.stringify(existing)); }
    else { rec = { id: uid("at"), userId, date: todayISO(), checkIn: punch, status, note: opts.note ?? "" }; d.attendance.unshift(rec); }
    logAudit(d, "Check-in", "Attendance", userId, `Checked in at ${new Date(punch.at).toLocaleTimeString()} · ${punch.siteName ?? punch.source}`);
    if (late) notify(d, { type: "attendance", severity: "warning", title: `Late check-in: ${d.users.find((u) => u.id === userId)?.name}`, body: `Checked in at ${new Date(punch.at).toLocaleTimeString()} (start ${cfg.workStart} + ${cfg.graceMinutes} min grace).`, link: "/attendance", dedupeKey: `late:${userId}:${todayISO()}` });
  });
  return ok(rec!);
}

export function checkOut(geo: GeoResult, note?: string): Result<AttendanceRecord> {
  const db = useDB.getState();
  const userId = db.currentUserId;
  const r = todaysRecord(userId);
  if (!r?.checkIn) return fail("Check in first.");
  if (r.checkOut) return fail("You have already checked out today.");
  const cfg = db.settings.attendance;
  if (cfg.requireLocation && !geo.ok) return fail(geo.message);
  const punch = buildPunch(geo, cfg.offices, r.checkIn.siteName, note);
  const hours = differenceInMinutes(parseISO(punch.at), parseISO(r.checkIn.at)) / 60;
  let out: AttendanceRecord | undefined;
  mutate((d) => {
    const rec = d.attendance.find((a) => a.id === r.id)!;
    rec.checkOut = punch;
    if (hours < cfg.halfDayHours && rec.status !== "On site") rec.status = "Half day";
    out = JSON.parse(JSON.stringify(rec));
    logAudit(d, "Check-out", "Attendance", userId, `Checked out after ${hours.toFixed(1)} h`);
  });
  return ok(out!);
}

export function workedHours(r: AttendanceRecord): number {
  if (!r.checkIn || !r.checkOut) return 0;
  return Math.max(0, differenceInMinutes(parseISO(r.checkOut.at), parseISO(r.checkIn.at)) / 60);
}

/** Manager correction (missed punch, leave, WFH approval). Always audited with a reason. */
export function regularize(input: { userId: string; date: string; status: AttendanceStatus; checkIn?: string; checkOut?: string; reason: string }): Result {
  const denied = authorize("attendance.manage"); if (denied) return fail(denied);
  if (input.reason.trim().length < 5) return fail("Give a reason (at least 5 characters).");
  const toIso = (t?: string) => (t ? new Date(`${input.date}T${t}:00`).toISOString() : undefined);
  mutate((d) => {
    let rec = d.attendance.find((a) => a.userId === input.userId && a.date === input.date);
    if (!rec) { rec = { id: uid("at"), userId: input.userId, date: input.date, status: input.status, note: "" }; d.attendance.unshift(rec); }
    rec.status = input.status;
    if (input.checkIn) rec.checkIn = { ...(rec.checkIn ?? { source: "manual" as const }), at: toIso(input.checkIn)!, source: "manual" };
    if (input.checkOut) rec.checkOut = { ...(rec.checkOut ?? { source: "manual" as const }), at: toIso(input.checkOut)!, source: "manual" };
    if (input.status === "Absent" || input.status === "Leave") { rec.checkIn = undefined; rec.checkOut = undefined; }
    rec.regularized = { byUserId: d.currentUserId, reason: input.reason, at: new Date().toISOString() };
    logAudit(d, "Regularized", "Attendance", input.userId, `${d.users.find((u) => u.id === input.userId)?.name} on ${input.date} → ${input.status}: ${input.reason}`);
  });
  return ok(undefined);
}

export function saveAttendanceSettings(patch: Partial<import("@/types").AttendanceSettings>): Result {
  const denied = authorize("attendance.manage"); if (denied) return fail(denied);
  mutate((d) => { d.settings.attendance = { ...d.settings.attendance, ...patch }; logAudit(d, "Updated", "Settings", "attendance", "Attendance policy updated"); });
  return ok(undefined);
}
