"use client";
import * as React from "react";
import { CheckCircle2, Copy, Mail, MessageCircle } from "lucide-react";
import { Button, Card, Input } from "@/components/ui/primitives";

/** Layout for client-facing pages (no staff chrome). Uses the company's document accent colour. */
export function PublicShell({ accent, company, children }: { accent: string; company: string; children: React.ReactNode }) {
  const safe = /^#[0-9a-fA-F]{3,8}$/.test(accent) ? accent : "#6d4aff";
  return (
    <div className="min-h-screen bg-canvas" style={{ ["--primary" as string]: safe, ["--primary-soft" as string]: `color-mix(in srgb, ${safe} 12%, white)` }}>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ background: safe }}>{company.slice(0, 1)}</span>
          <span className="font-semibold">{company}</span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
      <footer className="pb-8 text-center text-[11px] text-muted">Secure link · the content of this page is carried in the link itself and isn&apos;t stored on a public server.</footer>
    </div>
  );
}

/** After a client submits: either applied on this device, or a response link to send back. */
export function SendBack({ applied, url, company, phone, email, subject, thanks = "Thank you — your response was recorded.", detail }: { applied: boolean; url: string; company: string; phone?: string; email?: string; subject: string; thanks?: string; detail?: string }) {
  const [copied, setCopied] = React.useState(false);
  if (applied) return (
    <Card className="p-6 text-center"><CheckCircle2 className="mx-auto h-10 w-10 text-success" /><p className="mt-2 text-lg font-semibold">{thanks}</p><p className="text-sm text-muted">{detail ?? `${company} has been notified.`}</p></Card>
  );
  const text = `${subject}: ${url}`;
  return (
    <Card className="p-5">
      <CheckCircle2 className="h-8 w-8 text-success" />
      <p className="mt-2 text-lg font-semibold">One last step: send your response to {company}</p>
      <p className="text-sm text-muted">Tap one option below. Your answer is packed into a secure link that only {company}&apos;s team can apply.</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <Button onClick={() => window.open(`https://wa.me/${(phone ?? "").replace(/[^\d]/g, "")}?text=${encodeURIComponent(text)}`, "_blank", "noopener")}><MessageCircle className="h-4 w-4" />WhatsApp</Button>
        <Button variant="outline" onClick={() => { window.location.href = `mailto:${email ?? ""}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`; }}><Mail className="h-4 w-4" />Email</Button>
        <Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); } }}><Copy className="h-4 w-4" />{copied ? "Copied" : "Copy link"}</Button>
      </div>
      <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="mt-3 font-mono text-[11px]" aria-label="Response link" />
    </Card>
  );
}
