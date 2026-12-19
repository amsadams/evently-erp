"use client";
import * as React from "react";
import { Copy, ExternalLink, Link2, Mail, MessageCircle, ShieldOff } from "lucide-react";
import { useDB } from "@/stores/db";
import { createQuoteShare, revokeQuoteShare } from "@/services/crm2";
import { computeQuote } from "@/lib/calculations/quote";
import { appOrigin, encodePayload, type QuoteSharePayload } from "@/lib/share";
import { fmtDate, fmtDateTime } from "@/lib/formatting";
import { Modal, toast } from "@/components/ui/overlays";
import { Alert, Button, Input, Skeleton } from "@/components/ui/primitives";
import type { DB, Quotation } from "@/types";

export function buildQuoteSharePayload(db: DB, q: Quotation, token: string, expiresAt: string): QuoteSharePayload {
  const t = computeQuote(q.body);
  const ev = db.events.find((e) => e.id === q.eventId);
  const s = db.settings;
  return {
    t: "quote", v: 1, token, quoteId: q.id, version: q.version, ref: q.ref, title: q.title,
    company: { name: s.name, legalName: s.legalName, phone: s.phone, email: s.email, address: s.address, accent: (s.docTemplates?.base.accent ?? s.primary).slice(0, 9) },
    client: db.clients.find((c) => c.id === q.clientId)?.name ?? "", event: { title: ev?.title ?? "", dates: ev ? (ev.startDate === ev.endDate ? fmtDate(ev.startDate) : `${fmtDate(ev.startDate)} – ${fmtDate(ev.endDate)}`) : "", venue: ev ? `${ev.venue}, ${ev.city}` : "" },
    validUntil: q.validUntil, expiresAt, taxMode: q.body.taxMode,
    lines: q.body.lines.map((l, i) => ({ id: l.id, group: db.departments.find((d) => d.id === l.departmentId)?.name ?? "General", name: l.name, description: l.description, qty: l.qty, unit: l.unit, rate: l.rate, discountPct: l.discountPct, taxRate: q.body.taxMode === "none" ? 0 : l.taxRate, net: t.lines[i].net })),
    charges: q.body.charges.map((c, i) => ({ label: c.label, net: t.charges[i].net })),
    totals: { taxable: t.taxable, tax: t.taxTotal, grand: t.grandTotal, advance: t.advanceAmount, advancePct: q.body.advancePct, breakdown: t.taxBreakdown.filter((b) => b.rate > 0).map((b) => ({ rate: b.rate, tax: b.tax })) },
    terms: q.body.terms, paymentTerms: q.body.paymentTerms, notes: q.body.notes,
  };
}

export function QuoteShareDialog({ q, open, onOpenChange }: { q: Quotation; open: boolean; onOpenChange: (o: boolean) => void }) {
  const db = useDB() as unknown as DB;
  const [url, setUrl] = React.useState("");
  const [err, setErr] = React.useState("");
  React.useEffect(() => {
    if (!open) return;
    setUrl(""); setErr("");
    const r = createQuoteShare(q.id);
    if (!r.ok) { setErr(r.error); return; }
    const fresh = useDB.getState().quotations.find((x) => x.id === q.id)!;
    encodePayload(buildQuoteSharePayload(useDB.getState() as unknown as DB, fresh, r.data.token, r.data.expiresAt))
      .then((p) => setUrl(`${appOrigin(db.settings.sharing.publicBaseUrl)}/share/quote#d=${p}`))
      .catch((e) => setErr(String(e?.message ?? e)));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const client = db.clients.find((c) => c.id === q.clientId);
  const msg = `Hello ${client?.name ?? ""}, please review our proposal ${q.ref} for ${db.events.find((e) => e.id === q.eventId)?.title ?? "your event"}: ${url}`;
  const copy = async () => { try { await navigator.clipboard.writeText(url); toast.success("Link copied"); } catch { toast.error("Copy failed", "Select the link and copy it manually."); } };
  const share = useDB((s) => s.quotations.find((x) => x.id === q.id)?.share);

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Share quotation as a web page" description="The client can view the proposal, comment on lines and accept, reject or request changes."
      footer={<>{share && !share.revoked && <Button variant="ghost" onClick={() => { revokeQuoteShare(q.id); toast.info("Link revoked", "Responses from it will be refused."); onOpenChange(false); }}><ShieldOff className="h-4 w-4" />Revoke link</Button>}<Button onClick={() => onOpenChange(false)}>Done</Button></>}>
      {err ? <Alert tone="danger">{err}</Alert> : !url ? <Skeleton className="h-24" /> : (
        <div className="space-y-4">
          <div className="flex gap-2"><Input readOnly value={url} aria-label="Quotation link" onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" /><Button variant="outline" onClick={copy}><Copy className="h-4 w-4" />Copy</Button></div>
          <div className="grid gap-2 sm:grid-cols-3">
            <Button variant="outline" onClick={() => window.open(`https://wa.me/${(client?.phone ?? "").replace(/[^\d]/g, "")}?text=${encodeURIComponent(msg)}`, "_blank", "noopener")}><MessageCircle className="h-4 w-4" />WhatsApp</Button>
            <Button variant="outline" onClick={() => { window.location.href = `mailto:${client?.email ?? ""}?subject=${encodeURIComponent(`Proposal ${q.ref}`)}&body=${encodeURIComponent(msg)}`; }}><Mail className="h-4 w-4" />Email</Button>
            <Button variant="outline" onClick={() => window.open(url, "_blank", "noopener")}><ExternalLink className="h-4 w-4" />Preview</Button>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-muted"><Link2 className="h-3.5 w-3.5" />Valid until {share ? fmtDateTime(share.expiresAt) : "—"} · version {q.version}. Revising the quotation makes this link out of date.</p>
          <Alert tone="info">The proposal travels inside the link, so it opens on any device. The client&apos;s answer comes back to you as a response link that you open while signed in.</Alert>
        </div>
      )}
    </Modal>
  );
}
