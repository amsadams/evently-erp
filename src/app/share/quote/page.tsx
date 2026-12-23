"use client";
import * as React from "react";
import { AlertTriangle, CheckCircle2, FileSignature, MessageSquarePlus, XCircle, Edit3 } from "lucide-react";
import { decodePayload, encodePayload, hashParam, quoteShareSchema, appOrigin, type QuoteResponsePayload, type QuoteSharePayload } from "@/lib/share";
import { money, fmtDate, fmtDateTime } from "@/lib/formatting";
import { initTheme } from "@/lib/theme";
import { useDB, hasSavedWorkspace, hydrateDB } from "@/stores/db";
import { applyQuoteResponse } from "@/services/crm2";
import { PublicShell, SendBack } from "@/components/public/public-shell";
import { Alert, Button, Card, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

type Decision = QuoteResponsePayload["decision"];

export default function PublicQuotePage() {
  const [q, setQ] = React.useState<QuoteSharePayload | null>(null);
  const [err, setErr] = React.useState("");
  const [decision, setDecision] = React.useState<Decision | "">("");
  const [name, setName] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [lineRemarks, setLineRemarks] = React.useState<Record<string, string>>({});
  const [openRemark, setOpenRemark] = React.useState<string | null>(null);
  const [agree, setAgree] = React.useState(false);
  const [formErr, setFormErr] = React.useState("");
  const [done, setDone] = React.useState<{ applied: boolean; url: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    initTheme(); if (hasSavedWorkspace()) hydrateDB(); // a client's phone never gets a workspace of its own
    const d = hashParam("d");
    decodePayload(d).then((raw) => {
      const p = quoteShareSchema.safeParse(raw);
      if (!p.success) throw new Error("This link is incomplete or has been altered.");
      setQ(p.data);
    }).catch((e) => setErr(e.message || "This link can't be opened."));
  }, []);

  if (err) return <PublicShell accent="#6d4aff" company="Quotation"><Alert tone="danger" title="Can't open this quotation">{err} Ask the sender for a fresh link.</Alert></PublicShell>;
  if (!q) return <PublicShell accent="#6d4aff" company="Loading…"><Skeleton className="h-96" /></PublicShell>;

  const expired = new Date(q.expiresAt) < new Date();
  const groups = q.lines.reduce<Record<string, typeof q.lines>>((a, l) => { (a[l.group] ??= []).push(l); return a; }, {});

  const submit = async () => {
    setFormErr("");
    if (!decision) { setFormErr("Choose accept, request changes or decline."); return; }
    if (name.trim().length < 2) { setFormErr("Enter your name."); return; }
    if (decision === "Accepted" && !agree) { setFormErr("Please confirm you accept the proposal and its terms."); return; }
    if (decision !== "Accepted" && !remarks.trim() && !Object.values(lineRemarks).some((v) => v.trim())) { setFormErr("Tell us what you'd like changed (overall or on specific lines)."); return; }
    setBusy(true);
    const resp: QuoteResponsePayload = {
      t: "quote-response", v: 1, token: q.token, quoteId: q.quoteId, version: q.version, ref: q.ref, decision, name: name.trim(), remarks: remarks.trim(),
      lineRemarks: Object.entries(lineRemarks).filter(([, v]) => v.trim()).map(([lineId, remark]) => ({ lineId, remark: remark.trim() })), at: new Date().toISOString(),
    };
    // Same device as the team (e.g. a tablet at the office): apply immediately.
    const local = useDB.getState().quotations.find((x) => x.id === q.quoteId && x.share?.token === q.token);
    if (local) { const r = applyQuoteResponse(resp, "link"); setBusy(false); if (r.ok) { setDone({ applied: true, url: "" }); return; } }
    const url = `${appOrigin()}/responses#r=${await encodePayload(resp)}`;
    setBusy(false);
    setDone({ applied: false, url });
  };

  return (
    <PublicShell accent={q.company.accent} company={q.company.name}>
      <div className="mb-5">
        <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-primary"><FileSignature className="h-3.5 w-3.5" />Proposal {q.ref} · v{q.version}</p>
        <h1 className="mt-1 text-2xl font-semibold">{q.title}</h1>
        <p className="mt-1 text-sm text-muted">Prepared for <strong className="text-ink">{q.client}</strong>{q.event.title && <> · {q.event.title}</>}{q.event.dates && <> · {q.event.dates}</>}{q.event.venue && <> · {q.event.venue}</>}</p>
        <p className="mt-1 text-xs text-muted">Valid until {fmtDate(q.validUntil)} · link expires {fmtDateTime(q.expiresAt)}</p>
      </div>
      {expired && <Alert tone="warning" title="This link has expired" className="mb-4">You can still read the proposal, but please ask {q.company.name} for an updated link to respond.</Alert>}

      <Card className="overflow-hidden">
        {Object.entries(groups).map(([g, ls]) => (
          <section key={g} className="border-b border-line last:border-b-0">
            <h2 className="bg-primary-soft px-4 py-2 text-xs font-semibold uppercase tracking-wide text-primary">{g}</h2>
            <ul className="divide-y divide-line">{ls.map((l) => (
              <li key={l.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><p className="text-sm font-medium">{l.name}</p>{l.description && <p className="text-xs text-muted">{l.description}</p>}
                    <p className="mt-0.5 text-xs text-muted">{l.qty} {l.unit} × {money(l.rate)}{l.discountPct ? ` · ${l.discountPct}% off` : ""}{l.taxRate ? ` · GST ${l.taxRate}%` : ""}</p></div>
                  <p className="shrink-0 text-sm font-semibold tabular-nums">{money(l.net)}</p>
                </div>
                {!expired && !done && (openRemark === l.id || lineRemarks[l.id] ? (
                  <Textarea className="mt-2 min-h-[56px] text-xs" placeholder="Your comment on this item…" value={lineRemarks[l.id] ?? ""} maxLength={500} onChange={(e) => setLineRemarks((x) => ({ ...x, [l.id]: e.target.value }))} aria-label={`Comment on ${l.name}`} />
                ) : <button onClick={() => setOpenRemark(l.id)} className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-primary"><MessageSquarePlus className="h-3.5 w-3.5" />Comment on this item</button>)}
              </li>))}</ul>
          </section>
        ))}
        {q.charges.length > 0 && <ul className="divide-y divide-line border-t border-line">{q.charges.map((c, i) => <li key={i} className="flex justify-between px-4 py-2 text-sm"><span>{c.label}</span><span className="tabular-nums">{money(c.net)}</span></li>)}</ul>}
        <div className="space-y-1 border-t border-line bg-canvas px-4 py-3 text-sm">
          <div className="flex justify-between text-muted"><span>Taxable value</span><span className="tabular-nums">{money(q.totals.taxable)}</span></div>
          {q.totals.breakdown.map((b) => <div key={b.rate} className="flex justify-between text-muted"><span>GST @ {b.rate}%</span><span className="tabular-nums">{money(b.tax)}</span></div>)}
          <div className="flex justify-between border-t border-line pt-1.5 text-lg font-bold"><span>Total</span><span className="tabular-nums">{money(q.totals.grand)}</span></div>
          <div className="flex justify-between text-xs text-muted"><span>Advance to confirm ({q.totals.advancePct}%)</span><span className="tabular-nums">{money(q.totals.advance)}</span></div>
        </div>
      </Card>

      {(q.paymentTerms || q.terms || q.notes) && (
        <Card className="mt-4 space-y-3 p-4 text-sm">
          {q.paymentTerms && <div><p className="font-semibold">Payment terms</p><p className="whitespace-pre-line text-muted">{q.paymentTerms}</p></div>}
          {q.terms && <div><p className="font-semibold">Terms & conditions</p><p className="whitespace-pre-line text-muted">{q.terms}</p></div>}
          {q.notes && <div><p className="font-semibold">Notes</p><p className="whitespace-pre-line text-muted">{q.notes}</p></div>}
        </Card>
      )}

      <div className="mt-6">
        {done ? <SendBack applied={done.applied} url={done.url} company={q.company.name} phone={q.company.phone} email={q.company.email} subject={`Response to proposal ${q.ref} v${q.version}`} /> : !expired && (
          <Card className="p-4">
            <h2 className="text-lg font-semibold">Your decision</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Decision">
              {([["Accepted", "Accept proposal", CheckCircle2, "border-success text-success"], ["Changes requested", "Request changes", Edit3, "border-warning text-warning"], ["Rejected", "Decline", XCircle, "border-danger text-danger"]] as const).map(([v, l, Icon, cls]) => (
                <button key={v} role="radio" aria-checked={decision === v} onClick={() => setDecision(v)} className={cn("flex items-center justify-center gap-2 rounded-lg border-2 px-3 py-3 text-sm font-semibold", decision === v ? cn(cls, "bg-surface") : "border-line text-muted hover:bg-subtle")}><Icon className="h-4 w-4" />{l}</button>
              ))}
            </div>
            <div className="mt-4 grid gap-3">
              {formErr && <Alert tone="danger"><span className="flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" />{formErr}</span></Alert>}
              <Field label="Your name"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" /></Field>
              <Field label={decision === "Accepted" ? "Remarks (optional)" : "What would you like us to change?"}><Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={2000} /></Field>
              {decision === "Accepted" && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={agree} onChange={(e) => setAgree(e.target.checked)} />I accept this proposal, the payment terms and the terms & conditions above.</label>}
              <Button onClick={submit} loading={busy} className="w-full sm:w-auto sm:justify-self-end">Submit response</Button>
            </div>
          </Card>
        )}
      </div>
    </PublicShell>
  );
}
