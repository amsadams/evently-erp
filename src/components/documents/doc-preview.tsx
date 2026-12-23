"use client";
import * as React from "react";
import { Download, ExternalLink, Printer } from "lucide-react";
import type { DocSnapshot } from "@/types";
import { useDB } from "@/stores/db";
import { pdfBlob, pdfFileName } from "@/lib/pdf/render";
import { Modal, toast } from "@/components/ui/overlays";
import { Alert, Button } from "@/components/ui/primitives";
import { PdfCanvas } from "./pdf-canvas";

/** Renders a document snapshot into a real PDF (jsPDF) and shows it inline on every device. */
export function DocPreview({ snapshot, open, onOpenChange }: { snapshot: DocSnapshot | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const settings = useDB((s) => s.settings);
  const [url, setUrl] = React.useState<string | null>(null);
  const [blob, setBlob] = React.useState<Blob | null>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (!open || !snapshot) return;
    let revoked: string | null = null;
    let cancelled = false;
    setUrl(null); setBlob(null); setError("");
    pdfBlob(snapshot, settings).then((b) => {
      if (cancelled) return;
      const u = URL.createObjectURL(b);
      revoked = u; setBlob(b); setUrl(u);
    }).catch((e) => { if (!cancelled) setError(String(e?.message ?? e)); });
    return () => { cancelled = true; if (revoked) URL.revokeObjectURL(revoked); };
  }, [open, snapshot, settings]);

  const download = () => {
    if (!url || !snapshot) return;
    const a = document.createElement("a");
    a.href = url ?? ""; a.download = pdfFileName(snapshot); a.click();
    toast.success("PDF downloaded", pdfFileName(snapshot));
  };
  /** Desktop browsers print from a hidden frame; phones can't, so the PDF opens in the device's viewer, which has Print. */
  const print = () => {
    if (!url) return;
    if (!(navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled) { window.open(url, "_blank"); return; }
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
    frame.src = url;
    frame.onload = () => { try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } catch { window.open(url, "_blank"); } };
    document.body.appendChild(frame);
    setTimeout(() => frame.remove(), 60000);
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} size="xl" title={snapshot?.title ?? "Document"} description={snapshot ? `${snapshot.docLabel} · ${snapshot.ref} · v${snapshot.version}` : undefined}
      footer={<>
        <Button variant="outline" onClick={() => url && window.open(url, "_blank")} disabled={!url}><ExternalLink className="h-4 w-4" />Open</Button>
        <Button variant="outline" onClick={print} disabled={!url}><Printer className="h-4 w-4" />Print</Button>
        <Button onClick={download} disabled={!blob}><Download className="h-4 w-4" />Download PDF</Button>
      </>}>
      {error ? <Alert tone="danger" title="Could not generate PDF">{error}</Alert>
        : <PdfCanvas blob={blob} className="h-[64dvh]" label={snapshot?.title ?? "PDF preview"} />}
    </Modal>
  );
}

/** Small hook to open a preview from anywhere. */
export function usePreview() {
  const [snap, setSnap] = React.useState<DocSnapshot | null>(null);
  const [open, setOpen] = React.useState(false);
  return {
    show: (s: DocSnapshot) => { setSnap(s); setOpen(true); },
    node: <DocPreview snapshot={snap} open={open} onOpenChange={setOpen} />,
  };
}
