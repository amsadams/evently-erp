"use client";
import { BellRing } from "lucide-react";
import { REMINDER_OPTIONS } from "@/lib/calculations/reminders";
import { cn } from "@/lib/utils";

/** Toggle chips for "remind me N minutes before". */
export function ReminderPicker({ label, value, onChange, disabled }: { label: string; value: number[]; onChange: (v: number[]) => void; disabled?: boolean }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted"><BellRing className="h-3.5 w-3.5" />{label}</p>
      <div className="flex flex-wrap gap-1.5">{REMINDER_OPTIONS.map((o) => {
        const on = value.includes(o.value);
        return <button key={o.value} type="button" disabled={disabled} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value].sort((a, b) => b - a))}
          className={cn("rounded-full border px-2.5 py-1 text-xs font-medium disabled:opacity-60", on ? "border-primary bg-primary-soft text-primary" : "border-line text-muted hover:bg-subtle")}>{o.label}</button>;
      })}</div>
    </div>
  );
}
