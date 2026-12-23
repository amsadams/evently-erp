"use client";
import * as React from "react";
import { decodePayload, feedbackShareSchema, hashParam, type FeedbackSharePayload } from "@/lib/share";
import { initTheme } from "@/lib/theme";
import { hasSavedWorkspace, hydrateDB } from "@/stores/db";
import { PublicShell } from "@/components/public/public-shell";
import { Alert, Skeleton } from "@/components/ui/primitives";
import { FeedbackForm } from "@/features/public/feedback-form";

export default function PublicFeedbackPage() {
  const [p, setP] = React.useState<FeedbackSharePayload | null>(null);
  const [err, setErr] = React.useState("");

  React.useEffect(() => {
    initTheme(); if (hasSavedWorkspace()) hydrateDB(); // a client's phone never gets a workspace of its own
    decodePayload(hashParam("d")).then((raw) => {
      const r = feedbackShareSchema.safeParse(raw);
      if (!r.success) throw new Error("This link is incomplete or has been altered.");
      setP(r.data);
    }).catch((e) => setErr(e.message || "This link can't be opened."));
  }, []);

  if (err) return <PublicShell accent="#6d4aff" company="Feedback"><Alert tone="danger" title="Can't open this feedback form">{err} Ask the sender for a fresh link.</Alert></PublicShell>;
  if (!p) return <PublicShell accent="#6d4aff" company="Loading…"><Skeleton className="h-96" /></PublicShell>;
  return <FeedbackForm payload={p} />;
}
