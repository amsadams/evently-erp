"use client";
import * as React from "react";
import { ArrowDown, ArrowUp, RotateCcw } from "lucide-react";
import { useDB } from "@/stores/db";
import { saveDocTemplates } from "@/services/crm2";
import { pdfBlob, resolveTemplate } from "@/lib/pdf/render";
import { quotationDoc } from "@/lib/documents/builders";
import { DEFAULT_DOC_TEMPLATE } from "@/mock-data/defaults";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/overlays";
import type { DB, DocHeaderStyle, DocKind, DocSection, DocTemplate, DocTemplates } from "@/types";
import { cn } from "@/lib/utils";

const KINDS: DocKind[] = ["Client Quotation", "Client Invoice", "Payment Receipt", "Credit Note", "Vendor Requirement", "Purchase / Work Order", "Expense Report", "Event Summary", "Settlement Statement", "Ledger Statement", "Run of Show"];
const SECTION_LABEL: Record<DocSection, string> = { parties: "Parties (from / to)", meta: "Reference details", items: "Line items / tables", totals: "Totals", notes: "Notes, bank & terms", signatures: "Signatures" };
const HEADERS: { id: DocHeaderStyle; label: string; desc: string }[] = [
  { id: "band", label: "Colour band", desc: "Full-width brand band" }, { id: "classic", label: "Classic", desc: "Logo left, title right" },
  { id: "minimal", label: "Minimal", desc: "Large title, quiet" }, { id: "centered", label: "Centered", desc: "Letterhead style" },
];
const TOGGLES: [keyof DocTemplate, string][] = [["showLogo", "Logo"], ["showCompanyDetails", "Company address & GSTIN"], ["showTaxBreakdown", "Tax breakdown rows"], ["showBank", "Bank details"], ["showTerms", "Terms & payment schedule"], ["showSignatures", "Signature lines"], ["showDisclaimer", "Disclaimer"], ["showPageNumbers", "Page numbers"]];

export function DocumentsTab({ admin }: { admin: boolean }) {
  const db = useDB() as unknown as DB;
  const saved = db.settings.docTemplates;
  const [draft, setDraft] = React.useState<DocTemplates>(saved);
  const [scope, setScope] = React.useState<"base" | DocKind>("base");
  const [url, setUrl] = React.useState<string | null>(null);
  React.useEffect(() => setDraft(saved), [saved]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const effective: DocTemplate = scope === "base" ? { ...DEFAULT_DOC_TEMPLATE, ...draft.base } : resolveTemplate(draft, scope);
  const overridden = (k: keyof DocTemplate) => scope !== "base" && draft.overrides[scope] && k in (draft.overrides[scope] ?? {});
  const set = <K extends keyof DocTemplate>(k: K, v: DocTemplate[K]) => setDraft((d) => scope === "base" ? { ...d, base: { ...d.base, [k]: v } } : { ...d, overrides: { ...d.overrides, [scope]: { ...(d.overrides[scope] ?? {}), [k]: v } } });
  const resetScope = () => setDraft((d) => { const o = { ...d.overrides }; delete o[scope as DocKind]; return { ...d, overrides: o }; });

  // Sample document for the preview: the newest stored document of this type, else a quotation.
  const sample = React.useMemo(() => {
    const kind = scope === "base" ? "Client Quotation" : scope;
    const doc = db.documents.find((d) => d.kind === kind && !d.superseded) ?? db.documents.find((d) => d.kind === "Client Quotation");
    return doc?.snapshot ?? (db.quotations[0] ? quotationDoc(db, db.quotations[0]) : null);
  }, [db, scope]);

  React.useEffect(() => {
    if (!sample) return;
    let revoke: string | null = null; let cancelled = false;
    const t = setTimeout(async () => {
      const b = await pdfBlob({ ...sample, kind: scope === "base" ? sample.kind : scope }, db.settings, effective);
      if (cancelled) return;
      revoke = URL.createObjectURL(b); setUrl(revoke);
    }, 350);
    return () => { cancelled = true; clearTimeout(t); if (revoke) URL.revokeObjectURL(revoke); };
  }, [sample, JSON.stringify(effective), scope]); // eslint-disable-line react-hooks/exhaustive-deps

  const order = effective.sectionOrder;
  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= order.length) return; const next = [...order]; [next[i], next[j]] = [next[j], next[i]]; set("sectionOrder", next); };
  const mark = (k: keyof DocTemplate) => (overridden(k) ? <Badge tone="primary" dot={false} className="ml-1 text-[9px]">override</Badge> : null);

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,420px)_1fr]">
      <Card>
        <CardHeader title="Document designer" description="Layout, colours and structure for every generated PDF. Issued documents re-render with the current design; their data never changes." />
        <div className="space-y-4 p-4">
          <Field label="Apply changes to">
            <Select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
              <option value="base">All documents (base design)</option>
              {KINDS.map((k) => <option key={k} value={k}>{k}{draft.overrides[k] ? " • customised" : ""}</option>)}
            </Select>
          </Field>
          {scope !== "base" && <div className="flex items-center justify-between rounded-lg bg-canvas px-3 py-2 text-xs text-muted"><span>Unchanged options inherit the base design.</span><Button size="sm" variant="ghost" onClick={resetScope} disabled={!draft.overrides[scope]}><RotateCcw className="h-3.5 w-3.5" />Use base</Button></div>}

          <div>
            <p className="mb-1.5 text-xs font-medium text-muted">Header style{mark("headerStyle")}</p>
            <div className="grid grid-cols-2 gap-2">{HEADERS.map((h) => (
              <button key={h.id} type="button" aria-pressed={effective.headerStyle === h.id} disabled={!admin} onClick={() => set("headerStyle", h.id)} className={cn("rounded-lg border p-2 text-left", effective.headerStyle === h.id ? "border-primary bg-primary-soft" : "border-line hover:bg-subtle")}>
                <HeaderThumb style={h.id} accent={effective.accent} /><p className="mt-1.5 text-xs font-semibold">{h.label}</p><p className="text-[10px] text-muted">{h.desc}</p>
              </button>))}</div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Accent colour"><div className="flex gap-2"><input type="color" aria-label="Accent colour" disabled={!admin} value={effective.accent} onChange={(e) => set("accent", e.target.value)} className="h-9 w-11 shrink-0 rounded border border-line bg-surface" /><Input disabled={!admin} value={effective.accent} onChange={(e) => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && set("accent", e.target.value)} /></div></Field>
            <Field label="Font"><Select disabled={!admin} value={effective.font} onChange={(e) => set("font", e.target.value as DocTemplate["font"])}><option value="helvetica">Sans (Helvetica)</option><option value="times">Serif (Times)</option><option value="courier">Mono (Courier)</option></Select></Field>
            <Field label="Table style"><Select disabled={!admin} value={effective.tableStyle} onChange={(e) => set("tableStyle", e.target.value as DocTemplate["tableStyle"])}><option value="striped">Striped</option><option value="grid">Grid</option><option value="plain">Plain</option></Select></Field>
            <Field label="Density"><Select disabled={!admin} value={effective.density} onChange={(e) => set("density", e.target.value as DocTemplate["density"])}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></Select></Field>
            <Field label="Paper"><Select disabled={!admin} value={effective.paper} onChange={(e) => set("paper", e.target.value as DocTemplate["paper"])}><option value="a4">A4</option><option value="letter">US Letter</option></Select></Field>
            <Field label="Watermark (optional)"><Input disabled={!admin} value={effective.watermark} placeholder="e.g. DRAFT" maxLength={24} onChange={(e) => set("watermark", e.target.value)} /></Field>
            <Field label="Document title override" className="col-span-2" hint="Leave blank to use the standard title (e.g. TAX INVOICE)."><Input disabled={!admin} value={effective.titleOverride} maxLength={40} onChange={(e) => set("titleOverride", e.target.value)} /></Field>
            <Field label="Footer text" className="col-span-2"><Input disabled={!admin} value={effective.footerText} maxLength={120} onChange={(e) => set("footerText", e.target.value)} /></Field>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted">Show on the document</p>
            <div className="grid grid-cols-2 gap-1.5">{TOGGLES.map(([k, l]) => (
              <label key={k} className="flex items-center gap-2 rounded-md border border-line px-2 py-1.5 text-xs"><input type="checkbox" className="accent-primary" disabled={!admin} checked={!!effective[k]} onChange={(e) => set(k, e.target.checked as never)} />{l}{mark(k)}</label>))}</div>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted">Section order{mark("sectionOrder")}</p>
            <ol className="space-y-1">{order.map((s, i) => (
              <li key={s} className="flex items-center gap-2 rounded-md border border-line px-2 py-1 text-xs"><span className="w-4 text-muted">{i + 1}</span><span className="flex-1">{SECTION_LABEL[s]}</span>
                <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Move ${SECTION_LABEL[s]} up`} disabled={!admin || i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Move ${SECTION_LABEL[s]} down`} disabled={!admin || i === order.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button></li>))}</ol>
          </div>
          {admin ? (
            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <Button variant="outline" disabled={!dirty} onClick={() => setDraft(saved)}>Discard</Button>
              <Button disabled={!dirty} onClick={() => { const r = saveDocTemplates(draft); if (r.ok) toast.success("Document design saved", "All new previews and downloads use it."); else toast.error(r.error); }}>Save design</Button>
            </div>
          ) : <Alert tone="info">Only administrators can change the document design.</Alert>}
        </div>
      </Card>
      <Card className="flex min-h-[70vh] flex-col overflow-hidden">
        <CardHeader title="Live preview" description={`${scope === "base" ? "Client Quotation" : scope} sample · real PDF output`} />
        {url ? <iframe src={url} title="Document design preview" className="min-h-[65vh] w-full flex-1 bg-subtle" /> : <Skeleton className="m-4 flex-1" />}
      </Card>
    </div>
  );
}

function HeaderThumb({ style, accent }: { style: DocHeaderStyle; accent: string }) {
  return (
    <div className="h-12 overflow-hidden rounded border border-line bg-white p-1" aria-hidden>
      {style === "band" && <div className="flex h-4 items-center justify-between rounded-sm px-1" style={{ background: accent }}><span className="h-1.5 w-8 rounded bg-white/80" /><span className="h-1.5 w-5 rounded bg-white/80" /></div>}
      {style === "classic" && <div className="flex items-center justify-between border-b border-gray-200 pb-1"><span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm" style={{ background: accent }} /><span className="h-1.5 w-8 rounded bg-gray-400" /></span><span className="h-1.5 w-6 rounded" style={{ background: accent }} /></div>}
      {style === "minimal" && <div><span className="block h-2.5 w-14 rounded bg-gray-700" /><span className="mt-1 block h-0.5 w-4" style={{ background: accent }} /></div>}
      {style === "centered" && <div className="flex flex-col items-center gap-0.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: accent }} /><span className="h-1.5 w-12 rounded bg-gray-500" /><span className="h-px w-full" style={{ background: accent }} /></div>}
      <div className="mt-1.5 space-y-0.5"><span className="block h-1 w-full rounded bg-gray-200" /><span className="block h-1 w-3/4 rounded bg-gray-200" /></div>
    </div>
  );
}
