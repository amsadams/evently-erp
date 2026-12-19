"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { endOfMonth, format, startOfMonth, eachDayOfInterval, getDay, parseISO } from "date-fns";
import { Clock, Crosshair, LocateFixed, LogIn, LogOut, MapPin, Plus, Trash2 } from "lucide-react";
import { z } from "zod";
import { useDB } from "@/stores/db";
import { useCurrentUser } from "@/hooks/use-app";
import { checkIn, checkOut, getPosition, regularize, saveAttendanceSettings, todaysRecord, workedHours, type GeoResult } from "@/services/attendance";
import { fmtDate, todayISO, toISODate } from "@/lib/formatting";
import { uid } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { DataTable } from "@/components/tables/data-table";
import { Modal, TabPanel, TabsRoot, toast } from "@/components/ui/overlays";
import { Alert, Avatar, Badge, Button, Card, CardHeader, EmptyState, Field, Input, NumberInput, Select, Stat, StatusBadge } from "@/components/ui/primitives";
import { FormDialog } from "@/components/forms/form-dialog";
import type { AttendanceRecord, AttendanceStatus, DB, Punch } from "@/types";
import { cn } from "@/lib/utils";

const time = (iso?: string) => (iso ? format(parseISO(iso), "hh:mm a") : "—");
const mapUrl = (p?: Punch) => (p?.lat !== undefined && p?.lng !== undefined ? `https://www.google.com/maps?q=${p.lat},${p.lng}` : undefined);

function PunchCell({ p }: { p?: Punch }) {
  if (!p) return <span className="text-muted">—</span>;
  const url = mapUrl(p);
  return (
    <div className="text-xs">
      <p className="font-medium text-ink">{time(p.at)}</p>
      <p className="flex items-center gap-1 text-muted">
        {p.source === "gps" ? <MapPin className={cn("h-3 w-3", p.withinGeofence ? "text-success" : "text-warning")} /> : null}
        {url ? <a href={url} target="_blank" rel="noopener noreferrer" className="truncate underline-offset-2 hover:underline">{p.siteName ?? "Map"}</a> : <span>{p.source === "manual" ? "Manual entry" : p.source === "denied" ? "Location denied" : "No location"}</span>}
        {p.accuracy ? <span>±{p.accuracy}m</span> : null}
      </p>
    </div>
  );
}

export default function AttendancePage() {
  const db = useDB() as unknown as DB;
  const { user, can } = useCurrentUser();
  const manager = can("attendance.manage");
  const [tab, setTab] = React.useState("today");
  const [now, setNow] = React.useState(() => new Date());
  const [busy, setBusy] = React.useState<"in" | "out" | null>(null);
  const [offsite, setOffsite] = React.useState<{ geo: GeoResult } | null>(null);
  const [site, setSite] = React.useState("");
  const [reg, setReg] = React.useState<Partial<AttendanceRecord> | null>(null);
  const [month, setMonth] = React.useState(format(new Date(), "yyyy-MM"));
  const [staff, setStaff] = React.useState("");
  React.useEffect(() => { const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t); }, []);

  const today = db.attendance.find((a) => a.userId === user.id && a.date === todayISO());
  const cfg = db.settings.attendance;

  const doIn = async () => {
    setBusy("in");
    const geo = await getPosition();
    setBusy(null);
    const r = checkIn(geo);
    if (r.ok) { toast.success("Checked in", `${time(r.data.checkIn?.at)} · ${r.data.checkIn?.siteName ?? "location not recorded"}`); return; }
    if (r.error.includes("outside every office")) { setSite(""); setOffsite({ geo }); return; }
    toast.error("Couldn't check in", r.error);
  };
  const doOut = async () => {
    setBusy("out");
    const geo = await getPosition();
    setBusy(null);
    const r = checkOut(geo);
    if (r.ok) toast.success("Checked out", `${workedHours(r.data).toFixed(1)} h today`); else toast.error("Couldn't check out", r.error);
  };

  const monthStart = startOfMonth(parseISO(`${month}-01`)), monthEnd = endOfMonth(monthStart);
  const inMonth = db.attendance.filter((a) => a.date >= toISODate(monthStart) && a.date <= toISODate(monthEnd) && (manager ? !staff || a.userId === staff : a.userId === user.id));
  const staffList = db.users.filter((u) => u.active);
  const workingDays = eachDayOfInterval({ start: monthStart, end: monthEnd > new Date() ? new Date() : monthEnd }).filter((d) => getDay(d) !== 0).length;

  const cols: ColumnDef<AttendanceRecord, unknown>[] = [
    { accessorKey: "date", header: "Date", cell: ({ row }) => <span className="whitespace-nowrap">{fmtDate(row.original.date, "EEE dd MMM")}</span> },
    ...(manager ? [{ id: "staff", accessorFn: (a: AttendanceRecord) => db.users.find((u) => u.id === a.userId)?.name ?? "", header: "Staff" } as ColumnDef<AttendanceRecord, unknown>] : []),
    { id: "in", accessorFn: (a) => a.checkIn?.at ?? "", header: "Check-in", cell: ({ row }) => <PunchCell p={row.original.checkIn} /> },
    { id: "out", accessorFn: (a) => a.checkOut?.at ?? "", header: "Check-out", cell: ({ row }) => <PunchCell p={row.original.checkOut} /> },
    { id: "hours", accessorFn: (a) => +workedHours(a).toFixed(2), header: "Hours", cell: ({ row }) => <span className="tabular-nums">{workedHours(row.original) ? workedHours(row.original).toFixed(1) : "—"}</span> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <div className="flex flex-wrap items-center gap-1"><StatusBadge status={row.original.status} />{row.original.regularized && <Badge tone="neutral" dot={false} className="text-[10px]">Regularized</Badge>}</div> },
    { id: "note", accessorFn: (a) => a.regularized?.reason ?? a.note, header: "Note", cell: ({ row }) => <span className="line-clamp-2 text-xs text-muted">{row.original.regularized?.reason ?? row.original.note}</span> },
    ...(manager ? [{ id: "act", header: "", enableSorting: false, cell: ({ row }: any) => <Button size="sm" variant="ghost" onClick={() => setReg(row.original)}>Regularize</Button> } as ColumnDef<AttendanceRecord, unknown>] : []),
  ];

  const summary = staffList.map((u) => {
    const rs = db.attendance.filter((a) => a.userId === u.id && a.date >= toISODate(monthStart) && a.date <= toISODate(monthEnd));
    const present = rs.filter((a) => ["Present", "Late", "On site", "Half day"].includes(a.status));
    const hours = present.reduce((s, a) => s + workedHours(a), 0);
    return { id: u.id, name: u.name, present: present.length, late: rs.filter((a) => a.status === "Late").length, half: rs.filter((a) => a.status === "Half day").length, onsite: rs.filter((a) => a.status === "On site").length, leave: rs.filter((a) => a.status === "Leave").length, absent: rs.filter((a) => a.status === "Absent").length, avg: present.length ? hours / present.length : 0, pct: workingDays ? Math.round((present.length / workingDays) * 100) : 0 };
  });

  return (
    <>
      <PageHeader title="Attendance" description={`Check in and out with your location. Office hours ${cfg.workStart}–${cfg.workEnd}, ${cfg.graceMinutes} min grace.`} />
      <Card className="mb-4 overflow-hidden">
        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary"><Clock className="h-6 w-6" /></span>
            <div><p className="text-2xl font-semibold tabular-nums">{format(now, "hh:mm a")}</p><p className="text-xs text-muted">{format(now, "EEEE, dd MMMM yyyy")}</p></div>
          </div>
          <div className="flex-1 text-sm">
            {today?.checkIn ? (
              <p>Checked in at <strong>{time(today.checkIn.at)}</strong> · {today.checkIn.siteName ?? "no location"} {today.checkOut && <>· out at <strong>{time(today.checkOut.at)}</strong> ({workedHours(today).toFixed(1)} h)</>} <StatusBadge status={today.status} className="ml-1" /></p>
            ) : today && ["Leave", "Absent"].includes(today.status) ? <p>Marked <StatusBadge status={today.status} /> for today.</p> : <p className="text-muted">You haven&apos;t checked in today.</p>}
            <p className="mt-1 text-xs text-muted">{cfg.requireLocation ? "Location is required. Your browser will ask for permission." : "Location is optional but recommended."} Your exact coordinates are visible only to managers.</p>
          </div>
          <div className="flex gap-2">
            <Button onClick={doIn} loading={busy === "in"} disabled={!!today?.checkIn || busy !== null}><LogIn className="h-4 w-4" />Check in</Button>
            <Button variant="outline" onClick={doOut} loading={busy === "out"} disabled={!today?.checkIn || !!today?.checkOut || busy !== null}><LogOut className="h-4 w-4" />Check out</Button>
          </div>
        </div>
      </Card>

      <TabsRoot value={tab} onValueChange={setTab} tabs={[
        { value: "today", label: manager ? "Today's board" : "My attendance" }, { value: "register", label: "Register" },
        ...(manager ? [{ value: "summary", label: "Monthly summary" }, { value: "policy", label: "Policy & locations" }] : []),
      ]}>
        <TabPanel value="today">
          {manager ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {staffList.map((u) => {
                const r = db.attendance.find((a) => a.userId === u.id && a.date === todayISO());
                return (
                  <Card key={u.id} className="flex items-center gap-3 p-3">
                    <Avatar name={u.name} className="h-9 w-9" />
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{u.name}</p><p className="truncate text-xs text-muted">{r?.checkIn ? `In ${time(r.checkIn.at)} · ${r.checkIn.siteName ?? "—"}` : "Not checked in"}{r?.checkOut ? ` · out ${time(r.checkOut.at)}` : ""}</p></div>
                    {r ? <StatusBadge status={r.status} /> : <Badge tone="neutral">Pending</Badge>}
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card>{db.attendance.filter((a) => a.userId === user.id).length === 0 ? <EmptyState title="No attendance yet" description="Check in to create your first record." /> :
              <ul className="divide-y divide-line">{db.attendance.filter((a) => a.userId === user.id).slice(0, 14).map((a) => (
                <li key={a.id} className="grid grid-cols-[1fr_auto] items-center gap-2 px-4 py-2.5 sm:grid-cols-[8rem_1fr_1fr_auto]">
                  <span className="text-sm font-medium">{fmtDate(a.date, "EEE dd MMM")}</span>
                  <span className="max-sm:hidden"><PunchCell p={a.checkIn} /></span><span className="max-sm:hidden"><PunchCell p={a.checkOut} /></span>
                  <StatusBadge status={a.status} />
                </li>))}</ul>}</Card>
          )}
        </TabPanel>
        <TabPanel value="register">
          <div className="mb-3 flex flex-wrap items-end gap-2">
            <Field label="Month"><Input type="month" value={month} onChange={(e) => setMonth(e.target.value || format(new Date(), "yyyy-MM"))} className="w-44" /></Field>
            {manager && <Field label="Staff"><Select value={staff} onChange={(e) => setStaff(e.target.value)} className="w-48"><option value="">All staff</option>{staffList.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>}
            {manager && <Button variant="outline" onClick={() => setReg({ userId: staff || staffList[0]?.id, date: todayISO(), status: "Present" })}><Plus className="h-4 w-4" />Add / correct entry</Button>}
          </div>
          <DataTable data={inMonth} columns={cols} csvName={`attendance-${month}`} pageSize={15} searchText={(a) => `${db.users.find((u) => u.id === a.userId)?.name} ${a.status} ${a.checkIn?.siteName ?? ""}`}
            filters={[{ key: "st", label: "Status", options: ["Present", "Late", "Half day", "On site", "Leave", "Absent"], get: (a) => a.status }]} initialSort={[{ id: "date", desc: true }]}
            empty={{ title: "No attendance for this month" }} />
        </TabPanel>
        {manager && (
          <TabPanel value="summary">
            <div className="mb-3 flex items-end gap-2"><Field label="Month"><Input type="month" value={month} onChange={(e) => setMonth(e.target.value || format(new Date(), "yyyy-MM"))} className="w-44" /></Field><p className="pb-2 text-xs text-muted">{workingDays} working days so far (Mon–Sat)</p></div>
            <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Average attendance" value={`${Math.round(summary.reduce((s, x) => s + x.pct, 0) / Math.max(1, summary.length))}%`} />
              <Stat label="Late marks" value={summary.reduce((s, x) => s + x.late, 0)} tone="warning" />
              <Stat label="On-site days" value={summary.reduce((s, x) => s + x.onsite, 0)} />
              <Stat label="Absences" value={summary.reduce((s, x) => s + x.absent, 0)} tone="danger" />
            </div>
            <DataTable data={summary} csvName={`attendance-summary-${month}`} pageSize={20}
              columns={[{ accessorKey: "name", header: "Staff" }, { accessorKey: "present", header: "Present" }, { accessorKey: "late", header: "Late" }, { accessorKey: "half", header: "Half day" }, { accessorKey: "onsite", header: "On site" }, { accessorKey: "leave", header: "Leave" }, { accessorKey: "absent", header: "Absent" },
                { accessorKey: "avg", header: "Avg hours", cell: ({ row }: any) => row.original.avg.toFixed(1) }, { accessorKey: "pct", header: "Attendance %", cell: ({ row }: any) => <span className={cn("font-medium", row.original.pct < 80 && "text-danger")}>{row.original.pct}%</span> }]} />
          </TabPanel>
        )}
        {manager && <TabPanel value="policy"><PolicyTab /></TabPanel>}
      </TabsRoot>

      <Modal open={!!offsite} onOpenChange={(o) => !o && setOffsite(null)} title="You're away from the office" size="sm"
        description={offsite?.geo.ok ? `Your location is outside every office geofence (accuracy ±${offsite.geo.fix.accuracy} m).` : undefined}
        footer={<><Button variant="outline" onClick={() => setOffsite(null)}>Cancel</Button><Button disabled={site.trim().length < 3} onClick={() => { const r = checkIn(offsite!.geo, { siteName: site.trim(), note: "Off-site check-in" }); if (r.ok) { toast.success("Checked in on site", site); setOffsite(null); } else toast.error(r.error); }}>Check in on site</Button></>}>
        <Field label="Where are you working from?" hint="e.g. venue name for a recce, client office, event site"><Input value={site} onChange={(e) => setSite(e.target.value)} list="venue-list" autoFocus /></Field>
        <datalist id="venue-list">{db.venues.map((v) => <option key={v.id} value={v.name} />)}</datalist>
        <p className="mt-3 text-xs text-muted">Off-site check-ins are marked “On site” and shown to your manager with the map location.</p>
      </Modal>

      <FormDialog open={!!reg} onOpenChange={(o) => !o && setReg(null)} title="Regularize attendance" description="Corrections are audited with your name and the reason." size="sm" submitLabel="Save correction"
        schema={z.object({ userId: z.string().min(1), date: z.string().min(1), status: z.enum(["Present", "Late", "Half day", "Absent", "Leave", "On site"]), checkIn: z.string().optional(), checkOut: z.string().optional(), reason: z.string().min(5, "Give a reason (min 5 characters)") })}
        fields={[{ name: "userId", label: "Staff", type: "select", required: true, options: staffList.map((u) => ({ value: u.id, label: u.name })) }, { name: "date", label: "Date", type: "date", required: true },
          { name: "status", label: "Status", type: "select", required: true, options: ["Present", "Late", "Half day", "On site", "Leave", "Absent"].map((s) => ({ value: s, label: s })) },
          { name: "checkIn", label: "Check-in time", type: "time" }, { name: "checkOut", label: "Check-out time", type: "time" }, { name: "reason", label: "Reason", type: "textarea", required: true }]}
        defaultValues={{ userId: reg?.userId ?? "", date: reg?.date ?? todayISO(), status: (reg?.status as AttendanceStatus) ?? "Present", checkIn: reg?.checkIn ? format(parseISO(reg.checkIn.at), "HH:mm") : "", checkOut: reg?.checkOut ? format(parseISO(reg.checkOut.at), "HH:mm") : "", reason: "" }}
        onSubmit={(v: any) => { const r = regularize({ ...v, checkIn: v.checkIn || undefined, checkOut: v.checkOut || undefined }); if (!r.ok) return r.error; toast.success("Attendance corrected"); }} />
      <span className="sr-only">{todaysRecord.name}</span>
    </>
  );
}

function PolicyTab() {
  const cfg = useDB((s) => s.settings.attendance);
  const [f, setF] = React.useState(cfg);
  const [locating, setLocating] = React.useState<string | null>(null);
  React.useEffect(() => setF(cfg), [cfg]);
  const dirty = JSON.stringify(f) !== JSON.stringify(cfg);
  const locateHere = async (id: string) => {
    setLocating(id);
    const g = await getPosition();
    setLocating(null);
    if (!g.ok) { toast.error("Location unavailable", g.message); return; }
    setF((x) => ({ ...x, offices: x.offices.map((o) => (o.id === id ? { ...o, lat: +g.fix.lat.toFixed(6), lng: +g.fix.lng.toFixed(6) } : o)) }));
  };
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card>
        <CardHeader title="Working hours" />
        <div className="grid grid-cols-2 gap-3 p-4">
          <Field label="Start"><Input type="time" value={f.workStart} onChange={(e) => setF({ ...f, workStart: e.target.value })} /></Field>
          <Field label="End"><Input type="time" value={f.workEnd} onChange={(e) => setF({ ...f, workEnd: e.target.value })} /></Field>
          <Field label="Grace (minutes)"><NumberInput value={f.graceMinutes} onChange={(n) => setF({ ...f, graceMinutes: Math.max(0, Math.min(120, n)) })} /></Field>
          <Field label="Half day below (hours)"><NumberInput value={f.halfDayHours} step={0.5} onChange={(n) => setF({ ...f, halfDayHours: Math.max(1, Math.min(8, n)) })} /></Field>
          <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={f.requireLocation} onChange={(e) => setF({ ...f, requireLocation: e.target.checked })} />Require location for check-in / out</label>
        </div>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title="Office geofences" description="Check-ins within the radius are marked as office; others require a site name." action={<Button size="sm" variant="outline" onClick={() => setF({ ...f, offices: [...f.offices, { id: uid("off"), name: "New office", lat: 19.076, lng: 72.8777, radiusM: 250 }] })}><Plus className="h-3.5 w-3.5" />Add office</Button>} />
        <div className="space-y-3 p-4">
          {f.offices.map((o, i) => (
            <div key={o.id} className="grid grid-cols-2 gap-2 rounded-lg border border-line p-3 sm:grid-cols-[1.5fr_1fr_1fr_.8fr_auto]">
              <Input aria-label="Office name" value={o.name} onChange={(e) => setF({ ...f, offices: f.offices.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} className="col-span-2 sm:col-span-1" />
              <NumberInput aria-label="Latitude" step={0.0001} min={-90} value={o.lat} onChange={(n) => setF({ ...f, offices: f.offices.map((x, j) => (j === i ? { ...x, lat: n } : x)) })} />
              <NumberInput aria-label="Longitude" step={0.0001} min={-180} value={o.lng} onChange={(n) => setF({ ...f, offices: f.offices.map((x, j) => (j === i ? { ...x, lng: n } : x)) })} />
              <NumberInput aria-label="Radius in metres" value={o.radiusM} onChange={(n) => setF({ ...f, offices: f.offices.map((x, j) => (j === i ? { ...x, radiusM: Math.max(50, n) } : x)) })} />
              <div className="flex gap-1">
                <Button variant="ghost" size="icon" aria-label="Use my current location" loading={locating === o.id} onClick={() => locateHere(o.id)}>{locating !== o.id && <LocateFixed className="h-4 w-4" />}</Button>
                <Button variant="ghost" size="icon" aria-label="Remove office" disabled={f.offices.length <= 1} onClick={() => setF({ ...f, offices: f.offices.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          ))}
          <p className="flex items-center gap-1 text-xs text-muted"><Crosshair className="h-3.5 w-3.5" />Columns: name · latitude · longitude · radius (m). Use the locate button while standing in the office.</p>
        </div>
      </Card>
      <div className="flex justify-end gap-2 lg:col-span-3">
        <Button variant="outline" disabled={!dirty} onClick={() => setF(cfg)}>Reset</Button>
        <Button disabled={!dirty} onClick={() => { const r = saveAttendanceSettings(f); if (r.ok) toast.success("Attendance policy saved"); else toast.error(r.error); }}>Save policy</Button>
      </div>
      <Alert tone="info" className="lg:col-span-3">Browser location works only over HTTPS (or localhost) and after the user allows it. GPS accuracy indoors can be 20–100 m, which is added to the geofence radius.</Alert>
    </div>
  );
}
