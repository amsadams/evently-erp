"use client";
import * as React from "react";
import { useDB } from "@/stores/db";
import { updateSettings } from "@/services/admin";
import { notificationPermission, requestNotificationPermission } from "@/lib/pwa/client";
import { Alert, Button, Card, CardHeader, Field, Input } from "@/components/ui/primitives";
import { toast } from "@/components/ui/overlays";
import { ReminderPicker } from "./reminder-picker";

/** Company defaults for meeting and lead follow-up reminders, plus this device's alert permission. */
export function RemindersCard({ admin }: { admin: boolean }) {
  const saved = useDB((s) => s.settings.reminders);
  const [f, setF] = React.useState(saved);
  const [perm, setPerm] = React.useState<string>("default");
  React.useEffect(() => setF(saved), [saved]);
  React.useEffect(() => setPerm(notificationPermission()), []);
  return (
    <Card className="mb-4">
      <CardHeader title="Reminders" description="Default timing. A meeting can have its own." />
      <div className="space-y-4 p-4">
        <ReminderPicker label="Meetings" value={f.meetingLeadMins} disabled={!admin} onChange={(v) => setF({ ...f, meetingLeadMins: v })} />
        <ReminderPicker label="Lead follow-ups" value={f.followUpLeadMins} disabled={!admin} onChange={(v) => setF({ ...f, followUpLeadMins: v })} />
        <Field label="Follow-up time when none is set" className="max-w-[14rem]"><Input type="time" disabled={!admin} value={f.defaultFollowUpTime} onChange={(e) => e.target.value && setF({ ...f, defaultFollowUpTime: e.target.value })} /></Field>
        {perm === "default" && <Button variant="outline" onClick={async () => setPerm(await requestNotificationPermission())}>Allow alerts on this device</Button>}
        {perm === "denied" && <Alert tone="warning">Alerts are blocked for this site. Allow them in the browser&apos;s site settings to see reminders while you use other apps.</Alert>}
        <Alert tone="info">Reminders appear while the app is open, including in the background. To be reminded when it is closed, add the meeting or follow-up to your phone calendar; the calendar file carries the same reminder times.</Alert>
      </div>
      {admin && <div className="flex justify-end border-t border-line px-4 py-3"><Button disabled={JSON.stringify(f) === JSON.stringify(saved)} onClick={() => { updateSettings({ reminders: f }); toast.success("Reminder settings saved"); }}>Save</Button></div>}
    </Card>
  );
}
