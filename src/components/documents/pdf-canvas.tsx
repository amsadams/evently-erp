"use client";
import * as React from "react";
import { Alert, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/**
 * Draws a PDF onto canvases with a bundled pdf.js. Android Chrome and installed PWAs cannot show a PDF inside an
 * <iframe> (they display a broken-document icon), so every preview in the app uses this instead.
 */
const MAX_PIXELS_WIDE = 2200; // keeps canvas memory within what phones allow

async function loadPdfJs() {
  // The legacy build also covers older Android WebViews.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  return pdfjs;
}

export function PdfCanvas({ blob, className, label = "PDF preview" }: { blob: Blob | null; className?: string; label?: string }) {
  const host = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(0);
  const [state, setState] = React.useState<"loading" | "ready" | "error">("loading");
  const [pages, setPages] = React.useState(0);

  // Follow the container width (rotation, split view); small changes such as a scrollbar are ignored.
  React.useEffect(() => {
    const el = host.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => { const w = Math.floor(e.contentRect.width); setWidth((p) => (Math.abs(p - w) > 24 ? w : p)); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  React.useEffect(() => {
    if (!blob || !width) return;
    let cancelled = false;
    let destroy: (() => void) | undefined;
    (async () => {
      try {
        const pdfjs = await loadPdfJs();
        const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
        destroy = () => { void task.destroy(); };
        const doc = await task.promise;
        const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), MAX_PIXELS_WIDE / width);
        const frag = document.createDocumentFragment();
        for (let n = 1; n <= doc.numPages; n++) {
          if (cancelled) return;
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: (width / base.width) * ratio });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
          canvas.className = "mb-3 block h-auto w-full rounded-md bg-white shadow-md last:mb-0";
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", `${label}, page ${n} of ${doc.numPages}`);
          await page.render({ canvas, viewport }).promise;
          frag.appendChild(canvas);
        }
        if (cancelled || !host.current) return;
        host.current.replaceChildren(frag); // swap in one go, so edits never flash an empty page
        setPages(doc.numPages); setState("ready");
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => { cancelled = true; destroy?.(); };
  }, [blob, width, label]);

  return (
    <div className={cn("scroll-thin relative overflow-y-auto overscroll-contain rounded-lg border border-line bg-subtle p-2 sm:p-4", className)} data-pdf-state={state}>
      {state === "error" && <Alert tone="warning" title="The preview can't be drawn on this browser">Use Open or Download to view the PDF.</Alert>}
      <div className="mx-auto max-w-[860px]">
        {state === "loading" && <Skeleton className="aspect-[210/297] w-full rounded-md" />}
        <div ref={host} />
      </div>
      {state === "ready" && pages > 1 && <p className="mt-2 text-center text-[11px] text-muted">{pages} pages</p>}
    </div>
  );
}
