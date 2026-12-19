"use client";
import * as React from "react";
import Link from "next/link";
import { Inbox, Star } from "lucide-react";
import { decodePayload, feedbackResponseSchema, hashParam, quoteResponseSchema, type FeedbackResponsePayload, type QuoteResponsePayload } from "@/lib/share";
import { applyFeedbackResponse, applyQuoteResponse } from "@/services/crm2";
import { useDB } from "@/stores/db";
import { fmtDateTime } from "@/lib/formatting";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, Button, Card, CardHeader, StatusBadge, Textarea } from "@/components/ui/primitives";
import { toast } from "@/components/ui/overlays";

type Parsed = { kind: "quote"; data: QuoteResponsePayload } | { kind: "feedback"; data: FeedbackResponsePayload };

export default function ResponsesPage() {
  const db = useDB();
  const [text, setText] = React.useState("");
  const [parsed, setParsed] = React.useState<Parsed | null>(null);
  const [err, setErr] = React.useState("");
  const [applied, setApplied] = React.useState<string | null>(null);

  const parse = async (raw: string) => {
    setErr(""); setParsed(null); setApplied(null);
    const code = raw.includes("#r=") ? raw.split("#r=")[1] : raw.includes("r=") ? new URLSearchParams(raw.split("#")[1] ?? raw).get("r") ?? raw : raw;
    try {
      const obj = await decodePayload(code.trim());
      const q = quoteResponseSchema.safeParse(obj);
      if (q.success) { setParsed({ kind: "quote", data: q.data }); return; }
      const f = feedbackResponseSchema.safeParse(obj);
      if (f.success) { setParsed({ kind: "feedback", data: f.data }); return; }
      setErr("This isn't a client response link.");
    } catch (e) { setErr((e as Error).message || "Couldn't read this response."); }
  };
  React.useEffect(() => { const r = hashParam("r"); if (r) { void parse(r); history.replaceState(null, "", "/responses"); } }, []);

  const apply = () => {
    if (!parsed) return;
    const r = parsed.kind === "quote" ? applyQuoteResponse(parsed.data, "imported") : applyFeedbackResponse({ ...parsed.data }, "imported");
    if (!r.ok) { setErr(r.error); return; }
    setApplied(parsed.kind === "quote" ? `/quotations/${parsed.data.quoteId}` : `/events/${parsed.data.eventId}`);
    toast.success("Response recorded");
  };

  return (
    <>
      <PageHeader title="Client responses" description="Open or paste a response link that a client sent back from a shared quotation or feedback form." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Paste a response link" />
          <div className="space-y-3 p-4">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="https://…/responses#r=…" className="font-mono text-xs" aria-label="Response link" />
            <Button onClick={() => parse(text)} disabled={!text.trim()}><Inbox className="h-4 w-4" />Read response</Button>
            {err && <Alert tone="danger">{err}</Alert>}
          </div>
        </Card>
        {parsed && (
          <Card>
            <CardHeader title={parsed.kind === "quote" ? `Quotation ${parsed.data.ref} · v${parsed.data.version}` : `Feedback · ${parsed.data.eventTitle}`} description={`From ${parsed.data.name} · ${fmtDateTime(parsed.data.at)}`} />
            <div className="space-y-3 p-4 text-sm">
              {parsed.kind === "quote" ? (<>
                <StatusBadge status={parsed.data.decision} />
                {parsed.data.remarks && <p className="rounded-md bg-canvas p-2">“{parsed.data.remarks}”</p>}
                {parsed.data.lineRemarks.length > 0 && <ul className="list-disc pl-5 text-xs text-muted">{parsed.data.lineRemarks.map((l) => <li key={l.lineId}><strong className="text-ink">{db.quotations.find((x) => x.id === parsed.data.quoteId)?.body.lines.find((x) => x.id === l.lineId)?.name ?? "Line"}:</strong> {l.remark}</li>)}</ul>}
              </>) : (<>
                <p className="flex items-center gap-1 text-lg font-semibold">{parsed.data.overall}<Star className="h-5 w-5 fill-amber text-amber" /> <span className="ml-2 text-sm font-normal text-muted">NPS {parsed.data.nps}/10</span></p>
                {parsed.data.liked && <p><strong>Liked:</strong> {parsed.data.liked}</p>}
                {parsed.data.improve && <p><strong>Improve:</strong> {parsed.data.improve}</p>}
              </>)}
              {applied ? <Link href={applied} className="inline-flex font-medium text-primary">Open the record →</Link> : <Button onClick={apply}>Record this response</Button>}
              <p className="text-xs text-muted">The response is checked against the link token, version and expiry before it is recorded.</p>
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
