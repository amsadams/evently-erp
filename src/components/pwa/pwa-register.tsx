"use client";
import * as React from "react";
import { registerServiceWorker } from "@/lib/pwa/client";

/** Registers the service worker on every page (including sign-in and client share pages) so offline fallback always works. */
export function PwaRegister() {
  React.useEffect(() => { void registerServiceWorker(() => undefined); }, []);
  return null;
}
