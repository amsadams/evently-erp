"use client";
import * as React from "react";
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, ChevronDown, RotateCcw, Sparkles } from "lucide-react";
import { useDB } from "@/stores/db";
import { saveDocTemplates } from "@/services/crm2";
import { pdfBlob, resolveTemplate } from "@/lib/pdf/render";
import { DOC_GROUPS, DOC_LOOKS, docKindLabel, sampleDocument } from "@/lib/documents/designs";
import { DEFAULT_DOC_TEMPLATE } from "@/mock-data/defaults";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select } from "@/components/ui/primitives";
import { toast } from "@/components/ui/overlays";
import { PdfCanvas } from "@/components/documents/pdf-canvas";
import type { DB, DocAlign, DocHeaderStyle, DocKind, DocSection, DocTemplate, DocTemplates } from "@/types";
import { cn } from "@/lib/utils";

const SECTION_LABEL: Record<DocSection, string> = { parties: "Parties (from / to)", meta: "Reference details", items: "Line items / tables", totals: "Totals", notes: "Notes, bank & terms", signatures: "Signatures" };
const HEADERS: { id: DocHeaderStyle; label: string; desc: string }[] = [
  { id: "band", label: "Colour band", desc: "Full-width brand band" }, { id: "classic", label: "Classic", desc: "Logo and name, ruled" },
  { id: "minimal", label: "Minimal", desc: "Large title, quiet" }, { id: "centered", label: "Centered", desc: "Letterhead style" },
];
const TOGGLES: [keyof DocTemplate, string][] = [["showLogo", "Logo"], ["showCompanyDetails", "Company address & GSTIN"], ["showTaxBreakdown", "Tax breakdown rows"], ["showBank", "Bank details"], ["showTerms", "Terms & payment schedule"], ["showSignatures", "Signature lines"], ["showDisclaimer", "Disclaimer"], ["showPageNumbers", "Page numbers"]];
type ColorKey = "accent" | "headerColor" | "headerTextColor" | "tableHeadColor" | "tableHeadTextColor" | "textColor";
const COLORS: { key: ColorKey; label: string; auto?: string }[] = [
  { key: "accent", label: "Accent" }, { key: "headerColor", label: "Header", auto: "Same as accent" }, { key: "headerTextColor", label: "Header text", auto: "Automatic" },
  { key: "tableHeadColor", label: "Table heading", auto: "Same as accent" }, { key: "tableHeadTextColor", label: "Table heading text", auto: "Automatic" }, { key: "textColor", label: "Body text", auto: "Standard" },
];

export function DocumentsTab({ admin }: { admin: boolean }) {
  const db = useDB() as unknown as DB;
  const saved = db.settings.docTemplates;
  const [draft, setDraft] = React.useState<DocTemplates>(saved);
  const [scope, setScope] = React.useState<"base" | DocKind>("base");
  const [blob, setBlob] = React.useState<Blob | null>(null);
  React.useEffect(() => setDraft(saved), [saved]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const ro = !admin;

  const effective: DocTemplate = scope === "base" ? { ...DEFAULT_DOC_TEMPLATE, ...draft.base } : resolveTemplate(draft, scope);
  const overridden = (k: keyof DocTemplate) => scope !== "base" && k in (draft.overrides[scope] ?? {});
  const patch = (p: Partial<DocTemplate>) => setDraft((d) => scope === "base" ? { ...d, base: { ...d.base, ...p } } : { ...d, overrides: { ...d.overrides, [scope]: { ...(d.overrides[scope] ?? {}), ...p } } });
  const set = <K extends keyof DocTemplate>(k: K, v: DocTemplate[K]) => patch({ [k]: v } as Partial<DocTemplate>);
  const resetScope = () => setDraft((d) => { const o = { ...d.overrides }; delete o[scope as DocKind]; return { ...d, overrides: o }; });

  const sample = React.useMemo(() => sampleDocument(db, scope === "base" ? "Client Quotation" : scope), [db, scope]);
  const columns = [...new Set((sample?.tables ?? []).flatMap((t) => t.columns.slice(1)))].filter((c) => c !== "Amount");

  React.useEffect(() => {
    if (!sample) return;
    let cancelled = false;
    const t = setTimeout(async () => { const b = await pdfBlob(sample, db.settings, effective); if (!cancelled) setBlob(b); }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [sample, JSON.stringify(effective)]); // eslint-disable-line react-hooks/exhaustive-deps

  const order = effective.sectionOrder;
  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= order.length) return; const next = [...order]; [next[i], next[j]] = [next[j], next[i]]; set("sectionOrder", next); };
  const mark = (...ks: (keyof DocTemplate)[]) => (ks.some(overridden) ? <Badge tone="primary" dot={false} className="ml-1.5 text-[10px]">changed</Badge> : null);
  const name = scope === "base" ? "All documents" : docKindLabel(scope);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Document designer" description="Choose a document, then style it. The design applies to PDFs opened from now on; saved figures never change." />
        <div className="space-y-3 p-4" role="group" aria-label="Document to style">
          <DocChip active={scope === "base"} onClick={() => setScope("base")}>All documents</DocChip>
          {DOC_GROUPS.map((g) => (
            <div key={g.label} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
              <p className="w-24 shrink-0 text-xs text-muted">{g.label}</p>
              <div className="flex flex-wrap gap-1.5">{g.kinds.map((k) => <DocChip key={k.kind} active={scope === k.kind} changed={!!Object.keys(draft.overrides[k.kind] ?? {}).length} onClick={() => setScope(k.kind)}>{k.label}</DocChip>)}</div>
            </div>))}
        </div>
      </Card>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,430px)_1fr]">
        <Card>
          <CardHeader title={name} description={scope === "base" ? "The starting design for every document." : "Anything you don't change follows All documents."}
            action={scope !== "base" ? <Button size="sm" variant="ghost" onClick={resetScope} disabled={ro || !draft.overrides[scope]}><RotateCcw className="h-3.5 w-3.5" />Use base</Button> : undefined} />
          <div className="divide-y divide-line">
            <Group title="Ready-made looks" open>
              <div className="grid grid-cols-3 gap-2">{DOC_LOOKS.map((l) => (
                <button key={l.id} type="button" disabled={ro} onClick={() => patch(l.design)} className="rounded-lg border border-line p-2 text-left hover:border-line-strong hover:bg-subtle disabled:opacity-60">
                  <HeaderThumb t={{ ...effective, ...l.design }} /><span className="mt-1.5 block text-xs font-semibold">{l.label}</span></button>))}</div>
            </Group>
            <Group title="Header" badge={mark("headerStyle", "titleAlign", "titleOverride")} open>
              <div className="grid grid-cols-2 gap-2">{HEADERS.map((h) => (
                <button key={h.id} type="button" aria-pressed={effective.headerStyle === h.id} disabled={ro} onClick={() => set("headerStyle", h.id)} className={cn("rounded-lg border p-2 text-left", effective.headerStyle === h.id ? "border-primary bg-primary-soft" : "border-line hover:bg-subtle")}>
                  <HeaderThumb t={{ ...effective, headerStyle: h.id }} /><span className="mt-1.5 block text-xs font-semibold">{h.label}</span><span className="block text-[11px] text-muted">{h.desc}</span>
                </button>))}</div>
              <AlignPicker label="Title position" value={effective.titleAlign} disabled={ro} onChange={(v) => set("titleAlign", v)} />
              <Field label="Document title override" hint="Leave blank to use the standard title (e.g. TAX INVOICE)."><Input disabled={ro} value={effective.titleOverride} maxLength={40} onChange={(e) => set("titleOverride", e.target.value)} /></Field>
            </Group>
            <Group title="Colours" badge={mark(...COLORS.map((c) => c.key))} open>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{COLORS.map((c) => <ColorField key={c.key} label={c.label} auto={c.auto} value={effective[c.key]} fallback={c.key.includes("Text") ? "#ffffff" : c.key === "textColor" ? "#182033" : effective.accent} disabled={ro} onChange={(v) => set(c.key, v)} />)}</div>
            </Group>
            <Group title="Text" badge={mark("font", "fontScale", "bodyAlign")}>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Font"><Select disabled={ro} value={effective.font} onChange={(e) => set("font", e.target.value as DocTemplate["font"])}><option value="helvetica">Sans (Helvetica)</option><option value="times">Serif (Times)</option><option value="courier">Mono (Courier)</option></Select></Field>
                <Field label="Text size"><Select disabled={ro} value={effective.fontScale} onChange={(e) => set("fontScale", e.target.value as DocTemplate["fontScale"])}><option value="small">Small</option><option value="normal">Normal</option><option value="large">Large</option></Select></Field>
              </div>
              <AlignPicker label="Text alignment" value={effective.bodyAlign} disabled={ro} onChange={(v) => set("bodyAlign", v)} hint="Applies to table text and notes. Amounts stay right-aligned so they add up at a glance." />
            </Group>
            <Group title="Table" badge={mark("tableStyle", "density", "hiddenColumns")}>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Table style"><Select disabled={ro} value={effective.tableStyle} onChange={(e) => set("tableStyle", e.target.value as DocTemplate["tableStyle"])}><option value="striped">Striped</option><option value="grid">Grid</option><option value="plain">Plain</option></Select></Field>
                <Field label="Spacing"><Select disabled={ro} value={effective.density} onChange={(e) => set("density", e.target.value as DocTemplate["density"])}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></Select></Field>
              </div>
              {scope !== "base" && columns.length > 0 && (
                <div><p className="mb-1.5 text-xs font-medium text-muted">Columns to show</p>
                  <div className="flex flex-wrap gap-1.5">{columns.map((c) => { const on = !effective.hiddenColumns.includes(c); return (
                    <button key={c} type="button" disabled={ro} aria-pressed={on} onClick={() => set("hiddenColumns", on ? [...effective.hiddenColumns, c] : effective.hiddenColumns.filter((x) => x !== c))} className={cn("rounded-full border px-2.5 py-1 text-xs font-medium", on ? "border-primary bg-primary-soft text-primary" : "border-line text-muted line-through")}>{c}</button>); })}</div></div>
              )}
            </Group>
            <Group title="Page" badge={mark("paper", "orientation", "margins", "watermark", "footerText")}>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Paper"><Select disabled={ro} value={effective.paper} onChange={(e) => set("paper", e.target.value as DocTemplate["paper"])}><option value="a4">A4</option><option value="letter">US Letter</option></Select></Field>
                <Field label="Orientation"><Select disabled={ro} value={effective.orientation} onChange={(e) => set("orientation", e.target.value as DocTemplate["orientation"])}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></Select></Field>
                <Field label="Margins"><Select disabled={ro} value={effective.margins} onChange={(e) => set("margins", e.target.value as DocTemplate["margins"])}><option value="narrow">Narrow</option><option value="normal">Normal</option><option value="wide">Wide</option></Select></Field>
                <Field label="Watermark (optional)"><Input disabled={ro} value={effective.watermark} placeholder="e.g. DRAFT" maxLength={24} onChange={(e) => set("watermark", e.target.value)} /></Field>
                <Field label="Footer text" className="col-span-2"><Input disabled={ro} value={effective.footerText} maxLength={120} onChange={(e) => set("footerText", e.target.value)} /></Field>
              </div>
            </Group>
            <Group title="Content and order" badge={mark("sectionOrder", ...TOGGLES.map(([k]) => k))}>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">{TOGGLES.map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 rounded-md border border-line px-2 py-1.5 text-xs"><input type="checkbox" className="accent-primary" disabled={ro} checked={!!effective[k]} onChange={(e) => set(k, e.target.checked as never)} />{l}</label>))}</div>
              <ol className="space-y-1">{order.map((s, i) => (
                <li key={s} className="flex items-center gap-2 rounded-md border border-line px-2 py-1 text-xs"><span className="w-4 text-muted">{i + 1}</span><span className="flex-1">{SECTION_LABEL[s]}</span>
                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Move ${SECTION_LABEL[s]} up`} disabled={ro || i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Move ${SECTION_LABEL[s]} down`} disabled={ro || i === order.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button></li>))}</ol>
            </Group>
          </div>
          <div className="sticky bottom-16 z-10 rounded-b-xl border-t border-line bg-surface p-3 md:bottom-0">
            {admin ? (
              <div className="flex items-center justify-end gap-2">
                {dirty && <span className="mr-auto flex items-center gap-1 text-xs text-muted"><Sparkles className="h-3.5 w-3.5" />Unsaved changes</span>}
                <Button variant="outline" disabled={!dirty} onClick={() => setDraft(saved)}>Discard</Button>
                <Button disabled={!dirty} onClick={() => { const r = saveDocTemplates(draft); if (r.ok) toast.success("Document design saved", "New previews and downloads use it."); else toast.error("Design not saved", r.error); }}>Save design</Button>
              </div>
            ) : <Alert tone="info">Only administrators can change the document design.</Alert>}
          </div>
        </Card>
        <Card className="flex flex-col overflow-hidden xl:sticky xl:top-16">
          <CardHeader title="Preview" description={scope === "base" ? "Shown on a quotation" : `Sample ${docKindLabel(scope).toLowerCase()} from your records`} />
          <PdfCanvas blob={blob} label="Document design preview" className="h-[70dvh] rounded-none border-0 xl:h-[calc(100dvh-10rem)]" />
        </Card>
      </div>
    </div>
  );
}

function DocChip({ active, changed, onClick, children }: { active: boolean; changed?: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium", active ? "border-primary bg-primary text-primary-fg" : "border-line text-ink hover:bg-subtle")}>{children}{changed && <span className={cn("h-1.5 w-1.5 rounded-full", active ? "bg-primary-fg" : "bg-primary")} title="Has its own design" />}</button>;
}

function Group({ title, badge, open, children }: { title: string; badge?: React.ReactNode; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group/doc">
      <summary className="flex cursor-pointer list-none items-center px-4 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">{title}{badge}<ChevronDown className="ml-auto h-4 w-4 text-muted transition-transform group-open/doc:rotate-180" /></summary>
      <div className="space-y-3 px-4 pb-4">{children}</div>
    </details>
  );
}

function AlignPicker({ label, value, onChange, disabled, hint }: { label: string; value: DocAlign; onChange: (v: DocAlign) => void; disabled?: boolean; hint?: string }) {
  const opts: { v: DocAlign; label: string; icon?: React.ReactNode }[] = [{ v: "auto", label: "Automatic" }, { v: "left", label: "Left", icon: <AlignLeft className="h-4 w-4" /> }, { v: "center", label: "Centre", icon: <AlignCenter className="h-4 w-4" /> }, { v: "right", label: "Right", icon: <AlignRight className="h-4 w-4" /> }];
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-xs font-medium text-muted">{label}</p>
      <div className="flex w-full rounded-lg border border-line p-0.5">{opts.map((o) => (
        <button key={o.v} type="button" disabled={disabled} aria-label={o.label} aria-pressed={value === o.v} onClick={() => onChange(o.v)} className={cn("flex h-8 flex-1 items-center justify-center rounded-md text-xs font-medium", value === o.v ? "bg-primary-soft text-primary" : "text-muted hover:bg-subtle")}>{o.icon ?? "Auto"}</button>))}</div>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function ColorField({ label, value, auto, fallback, onChange, disabled }: { label: string; value: string; auto?: string; fallback: string; onChange: (v: string) => void; disabled?: boolean }) {
  const [text, setText] = React.useState(value);
  React.useEffect(() => setText(value), [value]);
  const valid = /^#[0-9a-fA-F]{6}$/;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs"><span className="font-medium text-muted">{label}</span>{auto && value && <button type="button" disabled={disabled} className="text-primary hover:underline" onClick={() => onChange("")}>Reset</button>}</div>
      <div className="flex gap-2">
        <input type="color" aria-label={`${label} colour`} disabled={disabled} value={valid.test(value) ? value : fallback} onChange={(e) => onChange(e.target.value)} className="h-9 w-11 shrink-0 cursor-pointer rounded border border-line bg-surface" />
        <Input aria-label={`${label} colour code`} disabled={disabled} placeholder={auto} value={text} maxLength={7} onChange={(e) => { setText(e.target.value); if (valid.test(e.target.value) || (auto && !e.target.value)) onChange(e.target.value); }} onBlur={() => setText(value)} />
      </div>
    </div>
  );
}

function HeaderThumb({ t }: { t: DocTemplate }) {
  const head = t.headerColor || t.accent, th = t.tableHeadColor || t.accent;
  return (
    <span className="block h-14 overflow-hidden rounded border border-line bg-white p-1" aria-hidden>
      {t.headerStyle === "band" && <span className="flex h-4 items-center justify-between rounded-sm px-1" style={{ background: head }}><span className="h-1.5 w-7 rounded bg-white/80" /><span className="h-1.5 w-4 rounded bg-white/80" /></span>}
      {t.headerStyle === "classic" && <span className="flex items-center justify-between border-b border-gray-200 pb-1"><span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm" style={{ background: head }} /><span className="h-1.5 w-6 rounded bg-gray-400" /></span><span className="h-1.5 w-5 rounded" style={{ background: head }} /></span>}
      {t.headerStyle === "minimal" && <span className="block"><span className="block h-2.5 w-12 rounded bg-gray-700" /><span className="mt-1 block h-0.5 w-4" style={{ background: head }} /></span>}
      {t.headerStyle === "centered" && <span className="flex flex-col items-center gap-0.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: head }} /><span className="h-1.5 w-10 rounded bg-gray-500" /></span>}
      <span className="mt-1.5 block space-y-1"><span className="block h-1.5 w-full rounded-sm" style={{ background: t.tableStyle === "plain" ? "#e5e7eb" : th }} /><span className="block h-1 w-full rounded bg-gray-200" /><span className="block h-1 w-3/4 rounded bg-gray-200" /></span>
    </span>
  );
}
