"use client";
import * as React from "react";
import { AlertTriangle, Star } from "lucide-react";
import { appOrigin, decodePayload, encodePayload, feedbackShareSchema, hashParam, type FeedbackResponsePayload, type FeedbackSharePayload } from "@/lib/share";
import { fmtDateTime } from "@/lib/formatting";
import { initTheme } from "@/lib/theme";
import { useDB, hydrateDB } from "@/stores/db";
import { applyFeedbackResponse } from "@/services/crm2";
import { PublicShell, SendBack } from "@/components/public/public-shell";
import { Alert, Button, Card, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

function Stars({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">{label}</span>
      <div className="flex gap-1" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => onChange(n)} className="p-0.5">
            <Star className={cn("h-7 w-7 transition-colors", n <= value ? "fill-amber text-amber" : "text-line-strong")} />
          </button>
        ))}
      </div>
    </div>
  );
}

export default function PublicFeedbackPage() {
  const [p, setP] = React.useState<FeedbackSharePayload | null>(null);
  const [err, setErr] = React.useState("");
  const [name, setName] = React.useState("");
  const [overall, setOverall] = React.useState(0);
  const [ratings, setRatings] = React.useState<Record<string, number>>({});
  const [nps, setNps] = React.useState<number | null>(null);
  const [liked, setLiked] = React.useState("");
  const [improve, setImprove] = React.useState("");
  const [testimonial, setTestimonial] = React.useState("");
  const [allow, setAllow] = React.useState(false);
  const [formErr, setFormErr] = React.useState("");
  const [done, setDone] = React.useState<{ applied: boolean; url: string } | null>(null);

  React.useEffect(() => {
    initTheme(); hydrateDB();
    decodePayload(hashParam("d")).then((raw) => {
      const r = feedbackShareSchema.safeParse(raw);
      if (!r.success) throw new Error("This link is incomplete or has been altered.");
      setP(r.data);
    }).catch((e) => setErr(e.message || "This link can't be opened."));
  }, []);

  if (err) return <PublicShell accent="#6d4aff" company="Feedback"><Alert tone="danger" title="Can't open this feedback form">{err}</Alert></PublicShell>;
  if (!p) return <PublicShell accent="#6d4aff" company="Loading…"><Skeleton className="h-96" /></PublicShell>;
  const expired = new Date(p.expiresAt) < new Date();

  const submit = async () => {
    setFormErr("");
    if (!overall) { setFormErr("Please give an overall rating."); return; }
    if (nps === null) { setFormErr("Please answer how likely you are to recommend us."); return; }
    if (name.trim().length < 2) { setFormErr("Please enter your name."); return; }
    const resp: FeedbackResponsePayload = {
      t: "feedback-response", v: 1, token: p.token, eventId: p.eventId, eventTitle: p.eventTitle, name: name.trim(), overall,
      ratings: Object.fromEntries(Object.entries(ratings).filter(([, v]) => v > 0)), nps, liked: liked.trim(), improve: improve.trim(), testimonial: testimonial.trim(), allowPublish: allow, at: new Date().toISOString(),
    };
    const local = useDB.getState().feedback?.find((f) => f.token === p.token && f.eventId === p.eventId);
    if (local) { const r = applyFeedbackResponse({ ...resp }, "link"); if (r.ok) { setDone({ applied: true, url: "" }); return; } }
    setDone({ applied: false, url: `${appOrigin()}/responses#r=${await encodePayload(resp)}` });
  };

  return (
    <PublicShell accent={p.company.accent} company={p.company.name}>
      <h1 className="text-2xl font-semibold">How did we do?</h1>
      <p className="mt-1 text-sm text-muted">Your feedback on <strong className="text-ink">{p.eventTitle}</strong>{p.dates && ` · ${p.dates}`}{p.venue && ` · ${p.venue}`}. It takes about a minute.</p>
      {expired && <Alert tone="warning" className="mt-4">This feedback link expired on {fmtDateTime(p.expiresAt)}. Please contact {p.company.name} for a new one.</Alert>}
      {done ? <div className="mt-6"><SendBack applied={done.applied} url={done.url} company={p.company.name} subject={`Feedback for ${p.eventTitle}`} /></div> : !expired && (
        <div className="mt-5 space-y-4">
          <Card className="space-y-3 p-4">
            <Stars label="Overall experience" value={overall} onChange={setOverall} />
            <div className="border-t border-line pt-3 space-y-2">{p.aspects.map((a) => <Stars key={a} label={a[0].toUpperCase() + a.slice(1)} value={ratings[a] ?? 0} onChange={(n) => setRatings((r) => ({ ...r, [a]: n }))} />)}</div>
          </Card>
          <Card className="p-4">
            <p className="text-sm font-medium">How likely are you to recommend {p.company.name} to a friend? (0–10)</p>
            <div className="mt-2 grid grid-cols-11 gap-1">{Array.from({ length: 11 }, (_, n) => (
              <button key={n} type="button" aria-pressed={nps === n} onClick={() => setNps(n)} className={cn("h-9 rounded-md border text-sm font-medium", nps === n ? "border-primary bg-primary text-primary-fg" : "border-line hover:bg-subtle")}>{n}</button>))}</div>
            <div className="mt-1 flex justify-between text-[11px] text-muted"><span>Not likely</span><span>Extremely likely</span></div>
          </Card>
          <Card className="grid gap-3 p-4">
            {formErr && <Alert tone="danger"><span className="flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" />{formErr}</span></Alert>}
            <Field label="What did you like most?"><Textarea value={liked} onChange={(e) => setLiked(e.target.value)} maxLength={2000} /></Field>
            <Field label="What could we do better?"><Textarea value={improve} onChange={(e) => setImprove(e.target.value)} maxLength={2000} /></Field>
            <Field label="A short testimonial (optional)"><Textarea value={testimonial} onChange={(e) => setTestimonial(e.target.value)} maxLength={1000} /></Field>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={allow} onChange={(e) => setAllow(e.target.checked)} />You may quote my testimonial with my first name.</label>
            <Field label="Your name"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" /></Field>
            <Button onClick={submit} className="w-full sm:w-auto sm:justify-self-end">Submit feedback</Button>
          </Card>
        </div>
      )}
    </PublicShell>
  );
}
