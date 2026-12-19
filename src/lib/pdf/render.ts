import type { CompanySettings, DocKind, DocSection, DocSnapshot, DocTemplate, DocTemplates } from "@/types";
import { DEFAULT_DOC_TEMPLATE } from "@/mock-data/defaults";

type Company = Pick<CompanySettings, "name" | "legalName" | "primary" | "logoText"> & Partial<Pick<CompanySettings, "address" | "phone" | "email" | "gstin" | "docTemplates">>;

/** Base template merged with the per-document-type override. */
export function resolveTemplate(t: DocTemplates | undefined, kind?: DocKind): DocTemplate {
  const base = { ...DEFAULT_DOC_TEMPLATE, ...(t?.base ?? {}) };
  return kind ? { ...base, ...(t?.overrides?.[kind] ?? {}) } : base;
}

type RGB = [number, number, number];
function hexToRgb(hex: string): RGB {
  const h = (hex || "#6D4AFF").replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const tint = (c: RGB, k: number): RGB => c.map((v) => Math.round(v + (255 - v) * k)) as RGB;

/** Render a document snapshot to a real PDF (client-side, via jsPDF), following the document designer settings. */
export async function renderPdf(snap: DocSnapshot, company: Company, templateOverride?: DocTemplate) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const T = templateOverride ?? resolveTemplate(company.docTemplates, snap.kind);
  const doc = new jsPDF({ unit: "pt", format: T.paper });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const compact = T.density === "compact";
  const M = compact ? 32 : 40;
  const F = T.font;
  const brand = hexToRgb(T.accent || company.primary);
  const ink: RGB = [24, 32, 51];
  const muted: RGB = [104, 112, 133];
  const fs = (n: number) => (compact ? n - 0.5 : n);
  const label = T.titleOverride?.trim() || snap.docLabel;

  // Watermark on every page (drawn first so content sits on top)
  const watermark = () => {
    if (!T.watermark.trim()) return;
    const g = doc as unknown as { GState?: new (o: { opacity: number }) => unknown; setGState?: (x: unknown) => void };
    doc.saveGraphicsState?.();
    if (g.GState && g.setGState) g.setGState(new g.GState({ opacity: 0.08 }));
    doc.setFont(F, "bold").setFontSize(64).setTextColor(...brand);
    doc.text(T.watermark.toUpperCase().slice(0, 24), W / 2, H / 2, { align: "center", angle: 35 });
    doc.restoreGraphicsState?.();
  };
  watermark();

  /* ---------- header ---------- */
  let y: number;
  const logo = (x: number, yy: number, size = 30) => {
    if (!T.showLogo) return 0;
    doc.setFillColor(...brand).roundedRect(x, yy, size, size, 6, 6, "F");
    doc.setTextColor(255, 255, 255).setFont(F, "bold").setFontSize(size / 2);
    doc.text((company.logoText || company.name).slice(0, 1).toUpperCase(), x + size / 2, yy + size * 0.66, { align: "center" });
    return size + 10;
  };
  const companyLines = T.showCompanyDetails ? [company.legalName, company.address, [company.phone, company.email].filter(Boolean).join(" | "), company.gstin ? `GSTIN: ${company.gstin}` : ""].filter(Boolean) as string[] : [company.legalName];
  const refLine = `${snap.ref}  |  v${snap.version}  |  ${snap.date}  |  ${snap.status}`;

  if (T.headerStyle === "band") {
    doc.setFillColor(...brand).rect(0, 0, W, 78, "F");
    doc.setFillColor(255, 255, 255).roundedRect(M, 22, 32, 32, 6, 6, "F");
    if (T.showLogo) { doc.setTextColor(...brand).setFont(F, "bold").setFontSize(16).text((company.logoText || company.name).slice(0, 1).toUpperCase(), M + 16, 44, { align: "center" }); }
    const lx = T.showLogo ? M + 42 : M;
    doc.setTextColor(255, 255, 255).setFont(F, "bold").setFontSize(fs(14)).text(company.name, lx, 38);
    doc.setFont(F, "normal").setFontSize(fs(8)).text(companyLines[0] ?? "", lx, 51);
    doc.setFont(F, "bold").setFontSize(fs(13)).text(label, W - M, 38, { align: "right", maxWidth: 280 });
    doc.setFont(F, "normal").setFontSize(fs(8.5)).text(refLine, W - M, 52, { align: "right" });
    y = 100;
    if (T.showCompanyDetails && companyLines.length > 1) { doc.setFontSize(fs(7.5)).setTextColor(...muted).text(companyLines.slice(1).join("   ·   "), M, 92, { maxWidth: W - 2 * M }); y = 108; }
  } else if (T.headerStyle === "centered") {
    const s = logo(W / 2 - 15, 28); void s;
    const ty = T.showLogo ? 74 : 44;
    doc.setTextColor(...ink).setFont(F, "bold").setFontSize(fs(15)).text(company.name, W / 2, ty, { align: "center" });
    doc.setFont(F, "normal").setFontSize(fs(8)).setTextColor(...muted).text(companyLines.join("   ·   "), W / 2, ty + 13, { align: "center", maxWidth: W - 2 * M });
    doc.setDrawColor(...brand).setLineWidth(1).line(M, ty + 24, W - M, ty + 24);
    doc.setFont(F, "bold").setFontSize(fs(13)).setTextColor(...brand).text(label, W / 2, ty + 44, { align: "center" });
    doc.setFont(F, "normal").setFontSize(fs(8.5)).setTextColor(...muted).text(refLine, W / 2, ty + 57, { align: "center" });
    y = ty + 78;
  } else if (T.headerStyle === "minimal") {
    doc.setTextColor(...ink).setFont(F, "bold").setFontSize(fs(20)).text(label, M, 52, { maxWidth: W - 2 * M - 160 });
    doc.setFont(F, "normal").setFontSize(fs(8.5)).setTextColor(...muted).text(refLine, M, 68);
    doc.setFont(F, "bold").setFontSize(fs(10)).setTextColor(...ink).text(company.name, W - M, 46, { align: "right" });
    doc.setFont(F, "normal").setFontSize(fs(7.5)).setTextColor(...muted);
    companyLines.forEach((l, i) => doc.text(l, W - M, 58 + i * 10, { align: "right", maxWidth: 220 }));
    y = Math.max(92, 66 + companyLines.length * 10);
    doc.setDrawColor(...brand).setLineWidth(2).line(M, y - 10, M + 40, y - 10);
  } else {
    const lw = logo(M, 34);
    doc.setTextColor(...ink).setFont(F, "bold").setFontSize(fs(14)).text(company.name, M + lw, 47);
    doc.setFont(F, "normal").setFontSize(fs(8)).setTextColor(...muted).text(companyLines.join("  ·  "), M + lw, 59, { maxWidth: 300 });
    doc.setFont(F, "bold").setFontSize(fs(13)).setTextColor(...brand).text(label, W - M, 47, { align: "right", maxWidth: 240 });
    doc.setFont(F, "normal").setFontSize(fs(9)).setTextColor(...muted).text(refLine, W - M, 62, { align: "right" });
    doc.setDrawColor(229, 232, 240).line(M, 80, W - M, 80);
    y = 98;
  }

  const ensure = (need: number) => { if (y + need > H - 70) { doc.addPage(); watermark(); y = 50; } };
  const lastY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
  const tableTheme = T.tableStyle === "grid" ? "grid" : T.tableStyle === "plain" ? "plain" : "striped";

  /* ---------- sections in the configured order ---------- */
  const notesShown = snap.notes.filter((n) => n.text.trim()).filter((n) => {
    const h = n.heading.toLowerCase();
    if (!T.showBank && h.includes("bank")) return false;
    if (!T.showTerms && (h.includes("terms") || h.includes("payment schedule"))) return false;
    return true;
  });
  const totalsShown = snap.totals.filter(([k]) => T.showTaxBreakdown || !/^(GST|Taxable value)/i.test(k));

  const render: Record<DocSection, () => void> = {
    parties: () => {
      if (!snap.parties.length) return;
      const colW = (W - 2 * M - 20) / snap.parties.length;
      let maxY = y;
      snap.parties.forEach((p, i) => {
        const x = M + i * (colW + 20);
        doc.setFont(F, "bold").setFontSize(fs(7.5)).setTextColor(...brand).text(p.label.toUpperCase(), x, y);
        let yy = y + 13;
        p.lines.forEach((ln, j) => {
          const wrapped = doc.splitTextToSize(ln, colW) as string[];
          doc.setFont(F, j === 0 ? "bold" : "normal").setFontSize(fs(9)).setTextColor(...ink).text(wrapped, x, yy);
          yy += wrapped.length * 11;
        });
        maxY = Math.max(maxY, yy);
      });
      y = maxY + 8;
    },
    meta: () => {
      if (!snap.meta.length) return;
      const rows: string[][] = [];
      for (let i = 0; i < snap.meta.length; i += 2) rows.push([snap.meta[i][0], snap.meta[i][1], snap.meta[i + 1]?.[0] ?? "", snap.meta[i + 1]?.[1] ?? ""]);
      autoTable(doc, {
        startY: y, theme: "plain", margin: { left: M, right: M }, body: rows,
        styles: { font: F, fontSize: fs(8.5), cellPadding: { top: 2, bottom: 2, left: 0, right: 6 }, textColor: ink },
        columnStyles: { 0: { textColor: muted, cellWidth: 74 }, 1: { fontStyle: "bold" }, 2: { textColor: muted, cellWidth: 74 }, 3: { fontStyle: "bold" } },
      });
      y = lastY() + 12;
    },
    items: () => {
      for (const t of snap.tables) {
        if (t.heading) { ensure(30); doc.setFont(F, "bold").setFontSize(fs(10)).setTextColor(...ink).text(t.heading, M, y + 4); y += 10; }
        autoTable(doc, {
          startY: y + 2, margin: { left: M, right: M, top: 50 }, head: [t.columns], theme: tableTheme,
          body: t.rows.map((r) => (r[0]?.startsWith("**") ? [{ content: r[0].slice(2), colSpan: t.columns.length, styles: { fontStyle: "bold" as const, fillColor: tint(brand, 0.9), textColor: brand } }] : r)),
          styles: { font: F, fontSize: fs(8.5), cellPadding: compact ? 3.5 : 5, textColor: ink, lineColor: [229, 232, 240], lineWidth: T.tableStyle === "plain" ? 0 : 0.4 },
          headStyles: T.tableStyle === "plain" ? { fillColor: false as unknown as RGB, textColor: brand, fontStyle: "bold", lineWidth: { bottom: 1 } as unknown as number, lineColor: brand } : { fillColor: brand, textColor: 255, fontStyle: "bold" },
          alternateRowStyles: T.tableStyle === "striped" ? { fillColor: tint(brand, 0.96) } : {},
          columnStyles: Object.fromEntries((t.align ?? []).map((a, i) => [i, { halign: a }])),
          didDrawPage: () => watermark(),
        });
        y = lastY() + 14;
      }
    },
    totals: () => {
      if (!totalsShown.length) return;
      const boxW = 270;
      ensure(totalsShown.length * 16 + 10);
      totalsShown.forEach(([k, v, strong]) => {
        if (strong) { doc.setFillColor(...tint(brand, 0.9)).rect(W - M - boxW - 6, y - 11, boxW + 6, 17, "F"); }
        doc.setFont(F, strong ? "bold" : "normal").setFontSize(fs(strong ? 10.5 : 9)).setTextColor(...(strong ? ink : muted));
        doc.text(k, W - M - boxW, y, { maxWidth: boxW - 95 });
        doc.setTextColor(...ink).text(v, W - M - 2, y, { align: "right" });
        y += 17;
      });
      y += 8;
    },
    notes: () => {
      for (const n of notesShown) {
        const lines = doc.splitTextToSize(n.text, W - 2 * M) as string[];
        ensure(14 + lines.length * 10.5);
        doc.setFont(F, "bold").setFontSize(fs(9)).setTextColor(...brand).text(n.heading, M, y);
        doc.setFont(F, "normal").setFontSize(fs(8.5)).setTextColor(...muted).text(lines, M, y + 12);
        y += 18 + lines.length * 10.5;
      }
    },
    signatures: () => {
      if (!T.showSignatures || !snap.signatures.length) return;
      ensure(70); y += 30;
      const w = (W - 2 * M - 30 * (snap.signatures.length - 1)) / snap.signatures.length;
      snap.signatures.forEach((s, i) => {
        const x = M + i * (w + 30);
        doc.setDrawColor(...muted).setLineWidth(0.5).line(x, y, x + w, y);
        doc.setFont(F, "normal").setFontSize(fs(8)).setTextColor(...muted).text(s, x, y + 11, { maxWidth: w });
      });
      y += 24;
    },
  };
  for (const s of T.sectionOrder) render[s]?.();

  if (T.showDisclaimer && snap.disclaimer) {
    const lines = doc.splitTextToSize(snap.disclaimer, W - 2 * M) as string[];
    ensure(lines.length * 10 + 10);
    doc.setFont(F, "italic").setFontSize(fs(8)).setTextColor(...muted).text(lines, M, y + 8);
  }

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...tint(brand, 0.7)).setLineWidth(0.5).line(M, H - 36, W - M, H - 36);
    doc.setFont(F, "normal").setFontSize(7.5).setTextColor(150, 156, 170);
    doc.text(`${T.footerText ? T.footerText + "  |  " : ""}${company.legalName}  |  ${snap.ref}`, M, H - 24, { maxWidth: W - 2 * M - 70 });
    if (T.showPageNumbers) doc.text(`Page ${i} of ${pages}`, W - M, H - 24, { align: "right" });
  }
  return doc;
}

export async function pdfBlob(snap: DocSnapshot, company: Company, template?: DocTemplate): Promise<Blob> {
  const doc = await renderPdf(snap, company, template);
  return doc.output("blob");
}

export const pdfFileName = (snap: DocSnapshot) => `${snap.ref.replace(/[^\w.-]+/g, "_")}_v${snap.version}.pdf`;
