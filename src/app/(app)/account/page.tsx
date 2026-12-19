"use client";
import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, LogOut, ShieldCheck } from "lucide-react";
import { useDB } from "@/stores/db";
import { useSession } from "@/stores/session";
import { useCurrentUser } from "@/hooks/use-app";
import { changePassword, logout } from "@/services/auth";
import { passwordProblems } from "@/lib/auth/crypto";
import { fmtDate, fmtDateTime, money } from "@/lib/formatting";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, Badge, Button, Card, CardHeader, DefinitionList, Field, Input, Stat, StatusBadge } from "@/components/ui/primitives";
import { toast } from "@/components/ui/overlays";

function Account() {
  const router = useRouter();
  const force = useSearchParams().get("force") === "1";
  const { user, role } = useCurrentUser();
  const db = useDB();
  const session = useSession((s) => s.session);
  const cred = db.credentials.find((c) => c.userId === user.id);
  const minLen = db.settings.security.passwordMinLength;
  const [cur, setCur] = React.useState("");
  const [next, setNext] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const problems = next ? passwordProblems(next, minLen) : [];
  const mine = db.attendance.filter((a) => a.userId === user.id).slice(0, 30);
  const incentives = db.incentives.filter((i) => i.userId === user.id);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    if (next !== confirm) { setError("The new passwords don't match."); return; }
    setBusy(true);
    const r = await changePassword(cur, next);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setCur(""); setNext(""); setConfirm("");
    toast.success("Password changed");
    if (force) router.replace("/dashboard");
  };

  return (
    <>
      <PageHeader title="My account" description="Your profile, password and personal records." actions={<Button variant="outline" onClick={() => { logout(); router.replace("/login"); }}><LogOut className="h-4 w-4" />Sign out</Button>} />
      {force && <Alert tone="warning" title="Set a new password to continue" className="mb-4">Your administrator issued a temporary password. Choose your own before using the app.</Alert>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Profile" />
          <div className="p-4"><DefinitionList cols={3} items={[["Name", user.name], ["Email", user.email], ["Phone", user.phone], ["Role", role?.name], ["Designation", user.designation ?? ""], ["Department", db.departments.find((d) => d.id === user.departmentId)?.name], ["Joined", fmtDate(user.joinedOn)], ["Last sign-in", fmtDateTime(cred?.lastLoginAt)], ["Password changed", fmtDateTime(cred?.changedAt)]]} /></div>
        </Card>
        <Card>
          <CardHeader title="Change password" description={`At least ${minLen} characters with upper & lower case, a number and a symbol.`} />
          <form onSubmit={submit} className="space-y-3 p-4" noValidate>
            {error && <Alert tone="danger">{error}</Alert>}
            <Field label="Current password"><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
            <Field label="New password" hint={problems.length ? `Needs ${problems.join(", ")}` : next ? "Strong password ✓" : undefined}><Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
            <Field label="Confirm new password" error={confirm && confirm !== next ? "Doesn't match" : undefined}><Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
            <Button type="submit" className="w-full" loading={busy} disabled={!cur || !next || problems.length > 0 || next !== confirm}><KeyRound className="h-4 w-4" />Update password</Button>
          </form>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Days present (30d)" value={mine.filter((a) => ["Present", "Late", "On site", "Half day"].includes(a.status)).length} />
        <Stat label="Late marks (30d)" value={mine.filter((a) => a.status === "Late").length} tone={mine.some((a) => a.status === "Late") ? "warning" : undefined} />
        <Stat label="Incentives earned" value={money(incentives.filter((i) => i.status !== "Rejected").reduce((s, i) => s + i.amount, 0))} />
        <Stat label="Incentives paid" value={money(incentives.filter((i) => i.status === "Paid").reduce((s, i) => s + i.amount, 0))} tone="success" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="My recent attendance" action={<Link href="/attendance" className="text-xs font-medium text-primary">Check in / out →</Link>} />
          <ul className="divide-y divide-line">{mine.slice(0, 8).map((a) => <li key={a.id} className="flex items-center justify-between px-4 py-2 text-sm"><span>{fmtDate(a.date, "EEE dd MMM")}</span><span className="text-xs text-muted">{a.checkIn ? fmtDateTime(a.checkIn.at).split(", ").pop() : "—"} → {a.checkOut ? fmtDateTime(a.checkOut.at).split(", ").pop() : "—"}</span><StatusBadge status={a.status} /></li>)}
            {mine.length === 0 && <li className="p-4 text-sm text-muted">No attendance yet.</li>}</ul></Card>
        <Card><CardHeader title="My incentives" action={<Link href="/incentives" className="text-xs font-medium text-primary">Register →</Link>} />
          <ul className="divide-y divide-line">{incentives.slice(0, 8).map((i) => <li key={i.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm"><span className="min-w-0 truncate">{i.ref} · {db.events.find((e) => e.id === i.eventId)?.title}</span><span className="font-medium tabular-nums">{money(i.amount)}</span><StatusBadge status={i.status} /></li>)}
            {incentives.length === 0 && <li className="p-4 text-sm text-muted">No incentives yet — convert a lead you own into a confirmed booking to earn one.</li>}</ul></Card>
      </div>
      <Card className="mt-4 p-4 text-xs text-muted"><ShieldCheck className="mr-1 inline h-4 w-4 text-success" />This device session started {session ? fmtDateTime(new Date(session.issuedAt).toISOString()) : "—"}{session?.remember ? " (kept signed in)" : " (ends when you close the browser)"}. You are signed out automatically after {db.settings.security.sessionTimeoutMin} minutes of inactivity. <Badge tone="neutral" dot={false}>Session {session?.id.slice(0, 6)}</Badge></Card>
    </>
  );
}

export default function AccountPage() { return <Suspense><Account /></Suspense>; }
