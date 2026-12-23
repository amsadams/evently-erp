"use client";
import * as React from "react";
import "@fontsource-variable/bricolage-grotesque/wght.css";
import { appOrigin, encodePayload, type FeedbackResponsePayload, type FeedbackSharePayload } from "@/lib/share";
import { fmtDateTime } from "@/lib/formatting";
import { useDB } from "@/stores/db";
import { applyFeedbackResponse } from "@/services/crm2";
import { SendBack } from "@/components/public/public-shell";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import "./feedback-form.css";

const WORDS = ["Tap a light to rate the event", "It let us down", "It could have been better", "It was good", "It was very good", "It was wonderful"];
const ASPECT_LABEL: Record<string, string> = { decor: "Décor and setting", catering: "Food and drink", coordination: "Team on the day", value: "Value for money" };
const NPS_WORDS = (n: number) => (n <= 6 ? "Thank you for being honest. Tell us why below." : n <= 8 ? "Good to hear. What would make it a 10?" : "That means a lot to the whole team.");

/** Radio-group behaviour shared by the lights and the small ratings: arrow keys move, one tab stop. */
function useRadioKeys(value: number, max: number, onChange: (n: number) => void) {
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = Math.min(max, Math.max(1, (value || 0) + step));
    onChange(next);
    e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]")[next - 1]?.focus();
  };
  return { onKeyDown, tab: (n: number) => (n === (value || 1) ? 0 : -1) };
}
const starLabel = (n: number) => `${n} star${n > 1 ? "s" : ""}`;

/** The overall rating: five festoon lights on a string. Lit lights warm the sky behind them. */
function FestoonRating({ value, onChange, locked }: { value: number; onChange: (n: number) => void; locked?: boolean }) {
  const keys = useRadioKeys(value, 5, onChange);
  return (
    <div className="fb-string">
      <svg className="fb-wire" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden><path d="M-2 0 Q50 44 102 0" vectorEffect="non-scaling-stroke" /></svg>
      <div role="radiogroup" aria-label="Overall experience" className="fb-lights" onKeyDown={locked ? undefined : keys.onKeyDown}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" disabled={locked} aria-checked={value === n} aria-label={starLabel(n)} tabIndex={keys.tab(n)} data-lit={n <= value || undefined} className="fb-light" onClick={() => onChange(n)}>
            <svg viewBox="0 0 44 66" aria-hidden><path className="fb-cap" d="M16 0h12v13H16z" /><path className="fb-bulb" d="M16 13h12c1 7 12 13 12 28a18 18 0 0 1-36 0c0-15 11-21 12-28Z" /><path className="fb-filament" d="M16 40c3-7 5 5 6-1s4 7 6 1" /></svg>
          </button>
        ))}
      </div>
    </div>
  );
}

function AspectRating({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const keys = useRadioKeys(value, 5, onChange);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
      <span className="text-[15px]">{label}</span>
      <div role="radiogroup" aria-label={label} className="-mx-1 flex" onKeyDown={keys.onKeyDown}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={starLabel(n)} tabIndex={keys.tab(n)} onClick={() => onChange(n)} className="flex h-11 w-11 items-center justify-center rounded-full">
            <span className={cn("h-5 w-5 rounded-full border-2 transition-colors", n <= value ? "border-[#e0a02f] bg-[#ffc65c]" : "border-line-strong")} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function FeedbackForm({ payload: p }: { payload: FeedbackSharePayload }) {
  const [name, setName] = React.useState("");
  const [overall, setOverall] = React.useState(0);
  const [ratings, setRatings] = React.useState<Record<string, number>>({});
  const [nps, setNps] = React.useState<number | null>(null);
  const [text, setText] = React.useState({ liked: "", improve: "", testimonial: "" });
  const [allow, setAllow] = React.useState(false);
  const [formErr, setFormErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<{ applied: boolean; url: string } | null>(null);
  const topRef = React.useRef<HTMLElement>(null);

  const expired = new Date(p.expiresAt) < new Date();
  const accent = /^#[0-9a-fA-F]{6}$/.test(p.company.accent) ? p.company.accent : "#6d4aff";
  const write = (k: keyof typeof text) => (e: React.ChangeEvent<HTMLTextAreaElement>) => setText((t) => ({ ...t, [k]: e.target.value }));

  const submit = async () => {
    if (busy) return;
    const problem = !overall ? "Tap a light at the top to give an overall rating." : nps === null ? "Choose how likely you are to recommend us." : name.trim().length < 2 ? "Enter your name so the team knows who to thank." : "";
    setFormErr(problem);
    if (problem || nps === null) return;
    setBusy(true);
    const resp: FeedbackResponsePayload = {
      t: "feedback-response", v: 1, token: p.token, eventId: p.eventId, eventTitle: p.eventTitle, name: name.trim(), overall, ratings, nps,
      liked: text.liked.trim(), improve: text.improve.trim(), testimonial: text.testimonial.trim(), allowPublish: allow && !!text.testimonial.trim(), at: new Date().toISOString(),
    };
    // Same device as the team (a tablet handed over at the event): record it straight away.
    const local = useDB.getState().feedback?.find((f) => f.token === p.token && f.eventId === p.eventId);
    const applied = !!local && applyFeedbackResponse(resp, "link").ok;
    setDone({ applied, url: applied ? "" : `${appOrigin()}/responses#r=${await encodePayload(resp)}` });
    setBusy(false);
    topRef.current?.scrollIntoView({ block: "start" });
  };

  return (
    <div className="min-h-dvh bg-surface" style={{ ["--primary" as string]: accent, ["--primary-hover" as string]: accent, ["--primary-soft" as string]: `color-mix(in srgb, ${accent} 14%, var(--surface))` }}>
      <header ref={topRef} className="fb-sky" data-level={overall} style={{ ["--accent" as string]: accent }}>
        <p className="fb-company">{p.company.name}</p>
        {expired ? <div className="h-10" /> : <FestoonRating value={overall} onChange={setOverall} locked={!!done} />}
        <div className="fb-title">
          <h1>{done ? `Thank you, ${name.trim().split(" ")[0]}` : `How was ${p.eventTitle}?`}</h1>
          <p>{[p.dates, p.venue].filter(Boolean).join(", ")}</p>
          {!expired && <p className="fb-word" aria-live="polite">{WORDS[overall]}</p>}
        </div>
      </header>

      <main className="mx-auto max-w-xl px-5 pb-12 pt-8">
        {expired && !done && <Alert tone="warning" title="This link has expired">It closed on {fmtDateTime(p.expiresAt)}. Ask {p.company.name} for a new one.</Alert>}
        {done && <SendBack applied={done.applied} url={done.url} company={p.company.name} phone={p.company.phone} subject={`Feedback for ${p.eventTitle}`} />}
        {!done && !expired && (
          <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-10">
            {p.aspects.length > 0 && (
              <section><h2 className="fb-h2">And the details?</h2><p className="mb-2 text-sm text-muted">Skip anything that didn&apos;t apply.</p>
                <div className="divide-y divide-line">{p.aspects.map((a) => <AspectRating key={a} label={ASPECT_LABEL[a] ?? a[0].toUpperCase() + a.slice(1)} value={ratings[a] ?? 0} onChange={(n) => setRatings((r) => ({ ...r, [a]: n }))} />)}</div>
              </section>)}

            <section><h2 className="fb-h2">Would you recommend {p.company.name} to a friend?</h2>
              <div className="mt-4 grid grid-cols-6 gap-1.5 sm:grid-cols-11">{Array.from({ length: 11 }, (_, n) => (
                <button key={n} type="button" aria-pressed={nps === n} onClick={() => setNps(n)} className={cn("h-11 rounded-lg text-[15px] font-semibold tabular-nums transition-colors", nps === n ? "bg-primary text-white" : "bg-subtle text-ink hover:bg-subtle-hover")}>{n}</button>))}</div>
              <div className="mt-2 flex justify-between text-xs text-muted"><span>0 is not at all</span><span>10 is definitely</span></div>
              <p className="mt-2 min-h-5 text-sm font-medium" aria-live="polite">{nps !== null && NPS_WORDS(nps)}</p>
            </section>

            <section className="space-y-5"><h2 className="fb-h2">In your own words</h2>
              <Field label="What did you like most?"><Textarea className="min-h-24 text-base" value={text.liked} onChange={write("liked")} maxLength={2000} /></Field>
              <Field label="What could we do better?"><Textarea className="min-h-24 text-base" value={text.improve} onChange={write("improve")} maxLength={2000} /></Field>
              <Field label="A line we could share with future clients (optional)"><Textarea className="min-h-20 text-base" value={text.testimonial} onChange={write("testimonial")} maxLength={1000} /></Field>
              {text.testimonial.trim() && <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 accent-primary" checked={allow} onChange={(e) => setAllow(e.target.checked)} />You may publish this line with my first name.</label>}
              <Field label="Your name"><Input className="h-12 text-base" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" /></Field>
            </section>

            <div className="space-y-3">
              {formErr && <Alert tone="danger">{formErr}</Alert>}
              <Button type="submit" disabled={busy} className="h-12 w-full text-base">Submit feedback</Button>
            </div>
          </form>
        )}
      </main>
      <footer className="px-5 pb-8 text-center text-xs text-muted">Your answers go only to {p.company.name}.</footer>
    </div>
  );
}
