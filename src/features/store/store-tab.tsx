"use client";
import * as React from "react";
import { useDB } from "@/stores/db";
import { saveStoreSettings } from "@/services/rentals";
import { Button, Card, CardHeader, Field, Input, NumberInput, Textarea } from "@/components/ui/primitives";
import { toast } from "@/components/ui/overlays";
import { StoreLinkCard } from "./store-link-card";
import type { StoreSettings } from "@/types";

const SWITCHES: [("enabled" | "showAvailability" | "showPrices"), string, string][] = [
  ["enabled", "Store open", "Off refuses new booking requests."],
  ["showAvailability", "Show availability", "Off removes all stock figures; customers can still send requests."],
  ["showPrices", "Show prices", "Off hides daily rates and totals."],
];

/** Admin settings for the public rental store. */
export function StoreTab({ admin }: { admin: boolean }) {
  const saved = useDB((s) => s.settings.store);
  const [f, setF] = React.useState(saved);
  React.useEffect(() => setF(saved), [saved]);
  const set = (p: Partial<StoreSettings>) => setF((x) => ({ ...x, ...p }));
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n) || lo));
  const save = () => {
    const { token: _token, ...patch } = f; void _token;
    const r = saveStoreSettings(patch);
    if (r.ok) toast.success("Store settings saved", "Copy a new link so other devices see the change."); else toast.error("Not saved", r.error);
  };
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_24rem]">
      <Card>
        <CardHeader title="Rental store" description="The public page where companies browse stock and request a booking." />
        <ul className="divide-y divide-line">{SWITCHES.map(([k, label, hint]) => (
          <li key={k}><label className="flex items-center justify-between gap-4 px-4 py-3 text-sm"><span><span className="font-medium">{label}</span><span className="block text-xs text-muted">{hint}</span></span>
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-primary" aria-label={label} disabled={!admin} checked={f[k]} onChange={(e) => set({ [k]: e.target.checked })} /></label></li>))}</ul>
        <div className="grid gap-3 border-t border-line p-4 sm:grid-cols-2">
          <Field label="Store name"><Input disabled={!admin} maxLength={80} value={f.title} onChange={(e) => set({ title: e.target.value })} /></Field>
          <Field label="Store colour"><div className="flex gap-2"><input type="color" aria-label="Pick store colour" disabled={!admin} value={/^#[0-9a-fA-F]{6}$/.test(f.accent) ? f.accent : "#0f5c4d"} onChange={(e) => set({ accent: e.target.value })} className="h-9 w-11 shrink-0 rounded border border-line bg-surface" /><Input disabled={!admin} maxLength={7} value={f.accent} onChange={(e) => set({ accent: e.target.value })} /></div></Field>
          <Field label="Introduction" className="sm:col-span-2"><Input disabled={!admin} maxLength={200} value={f.tagline} onChange={(e) => set({ tagline: e.target.value })} /></Field>
          <Field label="Notice needed (days)"><NumberInput disabled={!admin} value={f.minNoticeDays} onChange={(n) => set({ minNoticeDays: Math.min(60, Math.max(0, Math.round(n))) })} /></Field>
          <Field label="Longest hire (days)"><NumberInput disabled={!admin} min={1} value={f.maxDays} onChange={(n) => set({ maxDays: clamp(n, 1, 365) })} /></Field>
          <Field label="Hire terms" className="sm:col-span-2"><Textarea disabled={!admin} maxLength={1000} value={f.terms} onChange={(e) => set({ terms: e.target.value })} /></Field>
        </div>
        {admin && <div className="flex justify-end border-t border-line px-4 py-3"><Button disabled={JSON.stringify(f) === JSON.stringify(saved)} onClick={save}>Save</Button></div>}
      </Card>
      <StoreLinkCard canShare={admin} canRotate={admin} />
    </div>
  );
}
