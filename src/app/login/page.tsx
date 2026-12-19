"use client";
import * as React from "react";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, KeyRound, Loader2, LockKeyhole } from "lucide-react";
import { useDB, hydrateDB } from "@/stores/db";
import { useSession } from "@/stores/session";
import { initTheme } from "@/lib/theme";
import { login } from "@/services/auth";
import { DEMO_PASSWORD } from "@/mock-data/seed-extra";
import { Alert, Avatar, Button, Card, Field, Input } from "@/components/ui/primitives";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const users = useDB((s) => s.users);
  const roles = useDB((s) => s.roles);
  const hydrated = useDB((s) => s.hydrated);
  const settings = useDB((s) => s.settings);
  const reason = useSession((s) => s.signedOutReason);
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [remember, setRemember] = React.useState(true);
  const [show, setShow] = React.useState(false);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { hydrateDB(); useSession.getState().load(); return initTheme(); }, []);

  const next = params.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : "/dashboard";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) { setError("Enter your email and password."); return; }
    setBusy(true); setError("");
    try {
      const r = await login(email, password, remember);
      if (!r.ok) { setError(r.error); return; }
      router.replace(r.data.mustChange ? "/account?force=1" : safeNext);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-xl font-bold text-primary-fg">{settings.logoText.slice(0, 1)}</span>
          <h1 className="text-2xl font-semibold">Sign in to {settings.name}</h1>
          <p className="mt-1 text-sm text-muted">Staff portal · Event ERP</p>
        </div>
        <Card className="p-5">
          {reason && <Alert tone="info" className="mb-4">{reason}</Alert>}
          <form onSubmit={submit} className="space-y-4" noValidate>
            {error && <Alert tone="danger">{error}</Alert>}
            <Field label="Work email"><Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" autoFocus /></Field>
            <Field label="Password">
              <div className="relative">
                <Input type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="pr-10" />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
              </div>
            </Field>
            <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" className="h-4 w-4 accent-primary" checked={remember} onChange={(e) => setRemember(e.target.checked)} />Keep me signed in on this device</label>
            <Button type="submit" className="w-full" loading={busy} disabled={!hydrated}>{!busy && <LockKeyhole className="h-4 w-4" />}Sign in</Button>
          </form>
          <p className="mt-4 text-center text-xs text-muted">Forgot your password? Ask an administrator to reset it from Settings → Users & roles.</p>
        </Card>

        <Card className="mt-4 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold"><KeyRound className="h-4 w-4 text-primary" />Demo accounts</p>
          <p className="mt-0.5 text-xs text-muted">Every demo account uses the password <code className="rounded bg-subtle px-1 font-mono">{DEMO_PASSWORD}</code>. Tap one to fill the form.</p>
          <div className="mt-3 grid gap-1.5">
            {!hydrated && <Loader2 className="mx-auto h-4 w-4 animate-spin text-muted" />}
            {hydrated && users.filter((u) => u.active).map((u) => (
              <button key={u.id} type="button" onClick={() => { setEmail(u.email); setPassword(DEMO_PASSWORD); setError(""); }} className="flex items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-canvas">
                <Avatar name={u.name} className="h-8 w-8" />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{u.name}</span><span className="block truncate text-xs text-muted">{roles.find((r) => r.id === u.roleId)?.name} · {u.email}</span></span>
              </button>
            ))}
          </div>
        </Card>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
