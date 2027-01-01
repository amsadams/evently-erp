"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as React from "react";
import { Check, Copy, Download, KeyRound, Lock, Monitor, Moon, Plus, Sun, Unlock, Upload, UserPlus } from "lucide-react";
import { z } from "zod";
import { useDB } from "@/stores/db";
import { THEMES, useTheme, type ThemeMode } from "@/lib/theme";
import { createStaff, resetPassword, setUserActive, unlockAccount, updateStaff } from "@/services/auth";
import { exportBackup, importBackup, priceFor, savePriceList } from "@/services/crm2";
import { updateSettings } from "@/services/admin";
import { fmtDateTime, money } from "@/lib/formatting";
import { staffChangeBlocked } from "@/lib/permissions";
import { Alert, Avatar, Badge, Button, Card, CardHeader, Field, Input, MoneyInput, NumberInput, Select, StatusBadge } from "@/components/ui/primitives";
import { Modal, confirm, toast } from "@/components/ui/overlays";
import { FormDialog } from "@/components/forms/form-dialog";
import type { DB, PriceList, User } from "@/types";
import { cn } from "@/lib/utils";

/* ============================ Appearance ============================ */
export function AppearanceTab() {
  const theme = useTheme((s) => s.theme);
  const mode = useTheme((s) => s.mode);
  const setT = useTheme((s) => s.set);
  const modes: { id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [{ id: "light", label: "Light", icon: Sun }, { id: "dark", label: "Dark", icon: Moon }, { id: "system", label: "Match device", icon: Monitor }];
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Mode" description="Saved on this device for your account." />
        <div className="grid grid-cols-3 gap-2 p-4 sm:max-w-md">{modes.map((m) => (
          <button key={m.id} aria-pressed={mode === m.id} onClick={() => setT({ mode: m.id })} className={cn("flex flex-col items-center gap-1.5 rounded-lg border p-3 text-sm font-medium", mode === m.id ? "border-primary bg-primary-soft text-primary" : "border-line hover:bg-subtle")}>
            <m.icon className="h-5 w-5" />{m.label}</button>))}</div>
      </Card>
      <Card>
        <CardHeader title="Colour theme" description="Changes the whole interface: canvas, surfaces, accent and charts. Works in light and dark mode." />
        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">{THEMES.map((t) => (
          <button key={t.id} aria-pressed={theme === t.id} onClick={() => setT({ theme: t.id })} className={cn("relative overflow-hidden rounded-xl border text-left transition-shadow hover:shadow-md", theme === t.id ? "border-primary ring-2 ring-primary/30" : "border-line")}>
            <div className="flex h-20" style={{ background: t.swatches[1] }}>
              <div className="w-10" style={{ background: t.swatches[2] }} />
              <div className="flex flex-1 flex-col justify-center gap-1.5 p-3"><span className="h-2 w-20 rounded" style={{ background: t.swatches[2], opacity: 0.8 }} /><span className="h-5 w-16 rounded-md" style={{ background: t.swatches[0] }} /></div>
            </div>
            <div className="bg-surface p-3"><p className="flex items-center gap-1.5 text-sm font-semibold">{theme === t.id && <Check className="h-4 w-4 text-primary" />}{t.name}</p><p className="text-xs text-muted">{t.description}</p></div>
          </button>))}</div>
      </Card>
      <Alert tone="info">Document colours are set separately in the Documents tab so PDFs keep your brand regardless of each user&apos;s screen theme.</Alert>
    </div>
  );
}

/* ============================ Pricing ============================ */
export function PricingTab({ admin }: { admin: boolean }) {
  const db = useDB() as unknown as DB;
  const [edit, setEdit] = React.useState<Partial<PriceList> | null>(null);
  const company = db.catalogue.filter((c) => c.scope === "company" && c.active);
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Price lists" description="Each client has a price list; quotations pick it up automatically and you can switch it per quotation." action={admin && <Button size="sm" onClick={() => setEdit({ name: "", kind: "special", adjustmentPct: -5, overrides: [], active: true, description: "" })}><Plus className="h-3.5 w-3.5" />New price list</Button>} />
        <div className="grid gap-3 p-4 md:grid-cols-2">{db.priceLists.map((p) => (
          <div key={p.id} className="rounded-lg border border-line p-3">
            <div className="flex items-start justify-between gap-2"><div><p className="font-semibold">{p.name}</p><p className="text-xs text-muted">{p.description}</p></div><div className="flex gap-1"><Badge tone={p.kind === "standard" ? "neutral" : p.kind === "special" ? "warning" : "primary"} dot={false} className="capitalize">{p.kind}</Badge>{!p.active && <Badge>Off</Badge>}</div></div>
            <p className="mt-2 text-sm">{p.adjustmentPct === 0 ? "Catalogue sales price" : `${p.adjustmentPct > 0 ? "+" : ""}${p.adjustmentPct}% on catalogue`}{p.overrides.length ? ` · ${p.overrides.length} custom item price${p.overrides.length > 1 ? "s" : ""}` : ""}</p>
            <p className="mt-1 text-xs text-muted">{db.clients.filter((c) => c.priceListId === p.id).length} clients assigned</p>
            {admin && <div className="mt-2 flex gap-2"><Button size="sm" variant="outline" onClick={() => setEdit(p)}>Edit</Button>{p.kind !== "standard" && <Button size="sm" variant="ghost" onClick={() => savePriceList({ ...p, active: !p.active })}>{p.active ? "Disable" : "Enable"}</Button>}</div>}
          </div>))}</div>
      </Card>
      <Card>
        <CardHeader title="Price comparison" description="Company catalogue items under each active list" />
        <div className="scroll-thin overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
          <thead className="bg-canvas text-xs text-muted"><tr><th className="px-3 py-2 text-left font-medium">Service</th>{db.priceLists.filter((p) => p.active).map((p) => <th key={p.id} className="px-3 py-2 text-right font-medium">{p.name}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{company.map((c) => <tr key={c.id}><td className="px-3 py-2">{c.name}</td>{db.priceLists.filter((p) => p.active).map((p) => { const r = priceFor(db, p.id, c); return <td key={p.id} className={cn("px-3 py-2 text-right tabular-nums", r.source === "custom" && "font-semibold text-primary")}>{money(r.rate)}</td>; })}</tr>)}</tbody>
        </table></div>
      </Card>
      {edit && <PriceListDialog initial={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function PriceListDialog({ initial, onClose }: { initial: Partial<PriceList>; onClose: () => void }) {
  const db = useDB() as unknown as DB;
  const [p, setP] = React.useState<Partial<PriceList>>({ overrides: [], ...initial });
  const [err, setErr] = React.useState("");
  const company = db.catalogue.filter((c) => c.scope === "company" && c.active);
  const ov = (id: string) => p.overrides?.find((o) => o.catalogueItemId === id);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={p.id ? `Edit ${p.name}` : "New price list"} size="lg"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => { const r = savePriceList(p as PriceList); if (!r.ok) { setErr(r.error); return; } toast.success("Price list saved", "New quotations use it; issued quotations keep their prices."); onClose(); }} disabled={!p.name?.trim()}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {err && <Alert tone="danger" className="sm:col-span-2">{err}</Alert>}
        <Field label="Name" required><Input value={p.name ?? ""} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
        <Field label="Type"><Select value={p.kind} disabled={p.kind === "standard" && !!p.id} onChange={(e) => setP({ ...p, kind: e.target.value as PriceList["kind"] })}><option value="standard">Standard (sales price)</option><option value="special">Special price</option><option value="custom">Custom contract</option></Select></Field>
        <Field label="Adjustment on catalogue price (%)" hint="Negative = discount, e.g. -10"><NumberInput min={-90} step={0.5} value={p.adjustmentPct ?? 0} onChange={(n) => setP({ ...p, adjustmentPct: n })} /></Field>
        <Field label="Description"><Input value={p.description ?? ""} onChange={(e) => setP({ ...p, description: e.target.value })} /></Field>
        <div className="sm:col-span-2">
          <p className="mb-1.5 text-xs font-medium text-muted">Custom item prices (override the % adjustment)</p>
          <div className="max-h-72 space-y-1.5 overflow-y-auto rounded-lg border border-line p-2">{company.map((c) => { const o = ov(c.id); return (
            <div key={c.id} className="grid grid-cols-[1fr_8rem_auto] items-center gap-2 text-sm">
              <span className="truncate">{c.name}<span className="block text-[11px] text-muted">Catalogue {money(c.rate)}</span></span>
              <MoneyInput aria-label={`Custom price for ${c.name}`} value={o?.rate ?? 0} placeholder="—" onChange={(m) => setP({ ...p, overrides: m > 0 ? [...(p.overrides ?? []).filter((x) => x.catalogueItemId !== c.id), { catalogueItemId: c.id, rate: m }] : (p.overrides ?? []).filter((x) => x.catalogueItemId !== c.id) })} />
              {o ? <Badge tone="primary" dot={false}>custom</Badge> : <span className="w-12" />}
            </div>); })}</div>
        </div>
      </div>
    </Modal>
  );
}

/* ============================ Staff accounts & security ============================ */
export function StaffSecurityTab({ admin, staffAdmin }: { admin: boolean; staffAdmin: boolean }) {
  const db = useDB() as unknown as DB & { currentUserId: string };
  const [dlg, setDlg] = React.useState<{ user?: User } | null>(null);
  const [secret, setSecret] = React.useState<{ name: string; email: string; pw: string } | null>(null);
  const [policy, setPolicy] = React.useState(db.settings.security);
  React.useEffect(() => setPolicy(db.settings.security), [db.settings.security]);
  const cred = (id: string) => db.credentials.find((c) => c.userId === id);
  const assignable = db.roles.filter((r) => !staffChangeBlocked(db, dlg?.user?.id, r.id));
  const locked = (id: string) => { const l = cred(id)?.lockedUntil; return !!l && new Date(l) > new Date(); };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Staff accounts" description="Each staff member signs in with their own email and password. New accounts get a one-time temporary password." action={staffAdmin && <Button size="sm" onClick={() => setDlg({})}><UserPlus className="h-3.5 w-3.5" />Add staff</Button>} />
        <div className="scroll-thin overflow-x-auto"><table className="w-full min-w-[760px] text-sm">
          <thead className="bg-canvas text-xs text-muted"><tr>{["Staff", "Role", "Department", "Last sign-in", "Status", ""].map((h) => <th key={h} className="px-3 py-2 text-left font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{db.users.map((u) => (
            <tr key={u.id}>
              <td className="px-3 py-2"><div className="flex items-center gap-2"><Avatar name={u.name} className="h-8 w-8" /><div><p className="font-medium">{u.name}</p><p className="text-xs text-muted">{u.email} · {u.designation}</p></div></div></td>
              <td className="px-3 py-2">{db.roles.find((r) => r.id === u.roleId)?.name}</td>
              <td className="px-3 py-2">{db.departments.find((d) => d.id === u.departmentId)?.name}</td>
              <td className="px-3 py-2 text-xs text-muted">{fmtDateTime(cred(u.id)?.lastLoginAt)}</td>
              <td className="px-3 py-2"><div className="flex flex-wrap gap-1"><StatusBadge status={u.active ? "Active" : "Archived"} />{locked(u.id) && <Badge tone="danger"><Lock className="mr-1 inline h-3 w-3" />Locked</Badge>}{cred(u.id)?.mustChange && <Badge tone="warning">Temp password</Badge>}</div></td>
              <td className="whitespace-nowrap px-3 py-2 text-right">{staffAdmin && staffChangeBlocked(db, u.id) && <span className="text-xs text-muted">Managed by administrators</span>}{staffAdmin && !staffChangeBlocked(db, u.id) && <>
                <Button size="sm" variant="ghost" onClick={() => setDlg({ user: u })}>Edit</Button>
                <Button size="sm" variant="ghost" onClick={async () => { if (!(await confirm({ title: `Reset password for ${u.name}?`, message: "A one-time temporary password is generated. Their current password stops working immediately.", confirmLabel: "Reset password" }))) return; const r = await resetPassword(u.id); if (r.ok) setSecret({ name: u.name, email: u.email, pw: r.data }); else toast.error(r.error); }}><KeyRound className="h-3.5 w-3.5" />Reset</Button>
                {locked(u.id) && <Button size="sm" variant="ghost" onClick={() => { const r = unlockAccount(u.id); if (r.ok) toast.success("Account unlocked"); else toast.error(r.error); }}><Unlock className="h-3.5 w-3.5" />Unlock</Button>}
                {u.id !== db.currentUserId && <Button size="sm" variant="ghost" onClick={() => { const r = setUserActive(u.id, !u.active); if (!r.ok) toast.error(r.error); else toast.info(u.active ? "Account deactivated" : "Account activated"); }}>{u.active ? "Deactivate" : "Activate"}</Button>}
              </>}</td>
            </tr>))}</tbody>
        </table></div>
      </Card>
      <Card>
        <CardHeader title="Sign-in & password policy" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Auto sign-out after (minutes idle)"><NumberInput disabled={!admin} value={policy.sessionTimeoutMin} onChange={(n) => setPolicy({ ...policy, sessionTimeoutMin: Math.max(5, Math.min(720, n)) })} /></Field>
          <Field label="Minimum password length"><NumberInput disabled={!admin} value={policy.passwordMinLength} onChange={(n) => setPolicy({ ...policy, passwordMinLength: Math.max(8, Math.min(64, n)) })} /></Field>
          <Field label="Lock after failed attempts"><NumberInput disabled={!admin} value={policy.maxFailedAttempts} onChange={(n) => setPolicy({ ...policy, maxFailedAttempts: Math.max(3, Math.min(20, n)) })} /></Field>
          <Field label="Lock duration (minutes)"><NumberInput disabled={!admin} value={policy.lockMinutes} onChange={(n) => setPolicy({ ...policy, lockMinutes: Math.max(1, Math.min(1440, n)) })} /></Field>
        </div>
        {admin && <div className="flex justify-end border-t border-line px-4 py-3"><Button disabled={JSON.stringify(policy) === JSON.stringify(db.settings.security)} onClick={() => { updateSettings({ security: policy }); toast.success("Security policy saved"); }}>Save policy</Button></div>}
      </Card>
      <Alert tone="warning" title="Production hardening">Passwords are hashed with PBKDF2-SHA256 (120k iterations) and accounts lock after repeated failures. In this browser-only build the data lives on the device; for production, move authentication, sessions (httpOnly cookies) and every permission check to the server.</Alert>

      <FormDialog open={!!dlg} onOpenChange={(o) => !o && setDlg(null)} size="md" title={dlg?.user ? "Edit staff" : "Add staff"} submitLabel={dlg?.user ? "Save" : "Create account"}
        schema={z.object({ name: z.string().min(2, "Name is required"), email: z.string().email("Enter a valid email"), phone: z.string().optional(), designation: z.string().optional(), roleId: z.string().min(1), departmentId: z.string().min(1) })}
        fields={[{ name: "name", label: "Full name", required: true }, { name: "email", label: "Work email (sign-in)", type: "email", required: true }, { name: "phone", label: "Phone" }, { name: "designation", label: "Designation" },
          { name: "roleId", label: "Role", type: "select", required: true, hint: dlg?.user?.id === db.currentUserId ? "Another administrator must change your role." : undefined, options: assignable.map((r) => ({ value: r.id, label: r.name })) }, { name: "departmentId", label: "Department", type: "select", required: true, options: db.departments.map((d) => ({ value: d.id, label: d.name })) }]}
        defaultValues={{ name: dlg?.user?.name ?? "", email: dlg?.user?.email ?? "", phone: dlg?.user?.phone ?? "", designation: dlg?.user?.designation ?? "", roleId: dlg?.user?.roleId ?? "r_coord", departmentId: dlg?.user?.departmentId ?? "dp1" }}
        onSubmit={async (v: any) => {
          if (dlg?.user) { const r = updateStaff(dlg.user.id, v); if (!r.ok) return r.error; toast.success("Staff updated"); return; }
          const r = await createStaff({ ...v, phone: v.phone ?? "", joinedOn: new Date().toISOString().slice(0, 10) });
          if (!r.ok) return r.error;
          setSecret({ name: v.name, email: v.email, pw: r.data.tempPassword });
        }} />
      <Modal open={!!secret} onOpenChange={(o) => !o && setSecret(null)} title="Temporary password" size="sm" footer={<Button onClick={() => setSecret(null)}>Done</Button>}>
        <p className="text-sm text-muted">Share this with <strong className="text-ink">{secret?.name}</strong> over a secure channel. It is shown only once; they must change it at first sign-in.</p>
        <div className="mt-3 rounded-lg bg-canvas p-3 font-mono text-sm"><p className="text-xs text-muted">Email</p><p>{secret?.email}</p><p className="mt-2 text-xs text-muted">Temporary password</p><p className="text-base font-semibold">{secret?.pw}</p></div>
        <Button variant="outline" className="mt-3 w-full" onClick={async () => { try { await navigator.clipboard.writeText(`${secret?.email}\n${secret?.pw}`); toast.success("Copied"); } catch { toast.error("Copy failed", "Select and copy manually."); } }}><Copy className="h-4 w-4" />Copy credentials</Button>
      </Modal>
    </div>
  );
}

/* ============================ Data ============================ */
export function DataTab({ admin }: { admin: boolean }) {
  const fileRef = React.useRef<HTMLInputElement>(null);
  const sharing = useDB((s) => s.settings.sharing);
  const [share, setShare] = React.useState(sharing);
  React.useEffect(() => setShare(sharing), [sharing]);
  const backup = () => {
    const file = exportBackup(); if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement("a"); a.href = url; a.download = `evently-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast.success("Backup downloaded", "Store it somewhere safe — it contains client and financial data.");
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="Backup & restore" description="Download everything as one JSON file, or restore from a previous backup." />
        <div className="space-y-3 p-4">
          <Button onClick={backup} disabled={!admin}><Download className="h-4 w-4" />Download backup</Button>
          <div>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
              if (f.size > 15 * 1024 * 1024) { toast.error("File too large", "Backups over 15 MB aren't supported."); return; }
              if (!(await confirm({ title: "Restore this backup?", message: `Everything currently in the app is replaced by "${f.name}". Download a backup first if you might need today's data.`, confirmLabel: "Restore", danger: true }))) return;
              const r = importBackup(await f.text());
              if (r.ok) toast.success("Backup restored"); else toast.error("Restore failed", r.error);
            }} />
            <Button variant="outline" disabled={!admin} onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" />Restore from file…</Button>
          </div>
          <Alert tone="warning">Backups contain client, vendor, staff and financial data. Treat the file as confidential.</Alert>
        </div>
      </Card>
      <Card>
        <CardHeader title="Client links" description="Web links for quotations and post-event feedback" />
        <div className="grid gap-3 p-4 sm:grid-cols-2">
          <Field label="Quotation link valid for (days)"><NumberInput disabled={!admin} value={share.quoteValidityDays} onChange={(n) => setShare({ ...share, quoteValidityDays: Math.max(1, Math.min(90, n)) })} /></Field>
          <Field label="Feedback link valid for (days)"><NumberInput disabled={!admin} value={share.feedbackValidityDays} onChange={(n) => setShare({ ...share, feedbackValidityDays: Math.max(1, Math.min(180, n)) })} /></Field>
          <Field label="Public app address" className="sm:col-span-2" hint="Used in shared links. Leave blank to use the current address."><Input disabled={!admin} placeholder="https://erp.yourcompany.com" value={share.publicBaseUrl} onChange={(e) => setShare({ ...share, publicBaseUrl: e.target.value })} /></Field>
        </div>
        {admin && <div className="flex justify-end border-t border-line px-4 py-3"><Button disabled={JSON.stringify(share) === JSON.stringify(sharing)} onClick={() => { if (share.publicBaseUrl && !/^https:\/\/[^\s/$.?#].[^\s]*$/i.test(share.publicBaseUrl)) { toast.error("Use an https:// address"); return; } updateSettings({ sharing: share }); toast.success("Link settings saved"); }}>Save</Button></div>}
      </Card>
    </div>
  );
}
