"use client";
import * as React from "react";
import Link from "next/link";
import { Inbox, Star } from "lucide-react";
import { decodePayload, feedbackResponseSchema, hashParam, quoteResponseSchema, type FeedbackResponsePayload, storeBookingSchema, type QuoteResponsePayload, type StoreBookingPayload } from "@/lib/share";
import { receiveBooking } from "@/services/rentals";
import { applyFeedbackResponse, applyQuoteResponse } from "@/services/crm2";
import { useDB } from "@/stores/db";
import { fmtDate, fmtDateTime } from "@/lib/formatting";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, Button, Card, CardHeader, StatusBadge, Textarea } from "@/components/ui/primitives";
import { toast } from "@/components/ui/overlays";

type Parsed = { kind: "quote"; data: QuoteResponsePayload } | { kind: "feedback"; data: FeedbackResponsePayload } | { kind: "booking"; data: StoreBookingPayload };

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
      const b = storeBookingSchema.safeParse(obj);
      if (b.success) { setParsed({ kind: "booking", data: b.data }); return; }
      setErr("This isn't a client response link.");
    } catch (e) { setErr((e as Error).message || "Couldn't read this response."); }
  };
  React.useEffect(() => { const r = hashParam("r"); if (r) { void parse(r); history.replaceState(null, "", "/responses"); } }, []);

  const apply = () => {
    if (!parsed) return;
    const r = parsed.kind === "quote" ? applyQuoteResponse(parsed.data, "imported") : parsed.kind === "booking" ? receiveBooking(parsed.data, "imported") : applyFeedbackResponse({ ...parsed.data }, "imported");
    if (!r.ok) { setErr(r.error); return; }
    setApplied(parsed.kind === "quote" ? `/quotations/${parsed.data.quoteId}` : parsed.kind === "booking" ? "/inventory?tab=bookings" : `/events/${parsed.data.eventId}`);
    toast.success("Response recorded");
  };

  return (
    <>
      <PageHeader title="Client responses" description="Open or paste a response link that a client sent back from a shared quotation, feedback form or the rental store." />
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
            <CardHeader title={parsed.kind === "quote" ? `Quotation ${parsed.data.ref} · v${parsed.data.version}` : parsed.kind === "booking" ? "Rental booking request" : `Feedback · ${parsed.data.eventTitle}`} description={`From ${parsed.kind === "booking" ? parsed.data.company : parsed.data.name} · ${fmtDateTime(parsed.data.at)}`} />
            <div className="space-y-3 p-4 text-sm">
              {parsed.kind === "quote" ? (<>
                <StatusBadge status={parsed.data.decision} />
                {parsed.data.remarks && <p className="rounded-md bg-canvas p-2">“{parsed.data.remarks}”</p>}
                {parsed.data.lineRemarks.length > 0 && <ul className="list-disc pl-5 text-xs text-muted">{parsed.data.lineRemarks.map((l) => <li key={l.lineId}><strong className="text-ink">{db.quotations.find((x) => x.id === parsed.data.quoteId)?.body.lines.find((x) => x.id === l.lineId)?.name ?? "Line"}:</strong> {l.remark}</li>)}</ul>}
              </>) : parsed.kind === "booking" ? (<>
                <p>{fmtDate(parsed.data.from)} to {fmtDate(parsed.data.to)}. Phone {parsed.data.phone}.</p>
                <ul className="list-disc pl-5">{parsed.data.lines.map((l) => <li key={l.itemId}>{l.qty} {db.inventory.find((i) => i.id === l.itemId)?.name ?? "Unknown item"}</li>)}</ul>
                {parsed.data.note && <p className="rounded-md bg-canvas p-2">“{parsed.data.note}”</p>}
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
