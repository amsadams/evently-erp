"use client";
import * as React from "react";
import Link from "next/link";
import { Inbox, Star } from "lucide-react";
import { useDB } from "@/stores/db";
import { fmtDate } from "@/lib/formatting";
import { PageHeader } from "@/components/layout/page-header";
import { Badge, Button, Card, CardHeader, EmptyState, Stat } from "@/components/ui/primitives";
import type { DB } from "@/types";

export default function FeedbackPage() {
  const db = useDB() as unknown as DB;
  const answered = db.feedback.filter((f) => f.response);
  const avg = answered.length ? answered.reduce((s, f) => s + f.response!.overall, 0) / answered.length : 0;
  const promoters = answered.filter((f) => f.response!.nps >= 9).length, detractors = answered.filter((f) => f.response!.nps <= 6).length;
  const nps = answered.length ? Math.round(((promoters - detractors) / answered.length) * 100) : 0;
  const aspects = [...new Set(answered.flatMap((f) => Object.keys(f.response!.ratings)))];
  const completedNoLink = db.events.filter((e) => e.status === "Completed" && !db.feedback.some((f) => f.eventId === e.id));
  return (
    <>
      <PageHeader title="Client feedback" description="Post-event feedback collected through shared links. Ask for it from each completed event." actions={<Link href="/responses"><Button variant="outline"><Inbox className="h-4 w-4" />Import a response</Button></Link>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Average rating" value={avg ? `${avg.toFixed(1)} / 5` : "—"} />
        <Stat label="Net Promoter Score" value={answered.length ? nps : "—"} tone={nps >= 50 ? "success" : nps < 0 ? "danger" : undefined} sub={`${promoters} promoters · ${detractors} detractors`} />
        <Stat label="Responses" value={answered.length} sub={`${db.feedback.length} links sent`} />
        <Stat label="Completed events without a request" value={completedNoLink.length} tone={completedNoLink.length ? "warning" : undefined} />
      </div>
      {aspects.length > 0 && <Card className="mb-4 flex flex-wrap gap-2 p-4">{aspects.map((a) => { const vs = answered.map((f) => f.response!.ratings[a]).filter(Boolean); return <Badge key={a} tone="primary" dot={false} className="capitalize">{a}: {(vs.reduce((s, v) => s + v, 0) / vs.length).toFixed(1)}/5</Badge>; })}</Card>}
      <div className="grid gap-4 lg:grid-cols-2">
        {db.feedback.map((f) => { const e = db.events.find((x) => x.id === f.eventId); const r = f.response; return (
          <Card key={f.id}>
            <CardHeader title={<Link href={`/events/${f.eventId}`} className="hover:text-primary">{e?.title}</Link>} description={`${e?.ref} · ${db.clients.find((c) => c.id === e?.clientId)?.name}`} action={r ? <span className="flex items-center gap-1 text-lg font-semibold">{r.overall}<Star className="h-5 w-5 fill-amber text-amber" /></span> : <Badge tone={new Date(f.expiresAt) < new Date() ? "danger" : "warning"}>{new Date(f.expiresAt) < new Date() ? "Expired" : "Awaiting"}</Badge>} />
            <div className="space-y-1.5 p-4 text-sm">{r ? (<>
              <p className="text-xs text-muted">{r.name} · {fmtDate(r.at)} · NPS {r.nps}</p>
              {r.liked && <p><strong>Liked:</strong> {r.liked}</p>}{r.improve && <p><strong>Improve:</strong> {r.improve}</p>}
              {r.testimonial && <blockquote className="border-l-2 border-primary pl-3 italic text-muted">“{r.testimonial}”</blockquote>}
            </>) : <p className="text-muted">Requested {fmtDate(f.createdAt)}.</p>}</div>
          </Card>); })}
        {db.feedback.length === 0 && <Card className="lg:col-span-2"><EmptyState title="No feedback yet" description="Open a completed event and use “Get feedback link”." /></Card>}
      </div>
      {completedNoLink.length > 0 && <Card className="mt-4"><CardHeader title="Ask for feedback" description="Completed events that haven't received a request" /><ul className="divide-y divide-line">{completedNoLink.map((e) => <li key={e.id}><Link href={`/events/${e.id}`} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-canvas"><span>{e.title} <span className="text-xs text-muted">{e.ref}</span></span><span className="text-xs font-medium text-primary">Open event →</span></Link></li>)}</ul></Card>}
    </>
  );
}
