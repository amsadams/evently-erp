"use client";
import * as React from "react";
import { decodePayload, hashParam, storeShareSchema, type StoreSharePayload } from "@/lib/share";
import { buildStoreSnapshot } from "@/lib/store-snapshot";
import { hasSavedWorkspace, hydrateDB, useDB } from "@/stores/db";
import { PublicShell } from "@/components/public/public-shell";
import { Alert, Skeleton } from "@/components/ui/primitives";
import { Storefront } from "./storefront";
import type { DB } from "@/types";

/** Chooses the data source: this device's live workspace when it owns the store, otherwise the snapshot carried in the link. */
export function StoreLoader() {
  const db = useDB() as unknown as DB & { hydrated: boolean };
  const [link, setLink] = React.useState<StoreSharePayload | null>(null);
  const [state, setState] = React.useState<{ ready: boolean; owner: boolean; err: string }>({ ready: false, owner: false, err: "" });

  React.useEffect(() => {
    // A visitor's phone must not be filled with a workspace just by opening the store.
    const owner = hasSavedWorkspace();
    if (owner) hydrateDB();
    const code = hashParam("d");
    if (!code) { setState({ ready: true, owner, err: "" }); return; }
    decodePayload(code).then((raw) => {
      const r = storeShareSchema.safeParse(raw);
      if (!r.success) throw new Error("This link is incomplete or has been altered.");
      setLink(r.data); setState({ ready: true, owner, err: "" });
    }).catch((e) => setState({ ready: true, owner, err: e.message || "This link can't be opened." }));
  }, []);

  if (!state.ready || (state.owner && !db.hydrated)) return <PublicShell accent="#0f5c4d" company="Loading…"><Skeleton className="h-96" /></PublicShell>;
  const notice = (title: string, body: string) => <PublicShell accent="#0f5c4d" company="Rental store"><Alert tone="warning" title={title}>{body}</Alert></PublicShell>;
  if (state.err) return notice("This store link doesn't work", `${state.err} Ask the company for the current link.`);
  const s = db.settings.store;
  const mine = state.owner && (!link || link.token === s.token);
  if (mine && s.enabled && !s.token) return notice("The store link hasn't been created yet", "Sign in, open Inventory & rentals, then Store listing, and copy the store link.");
  if (mine) return s.enabled ? <Storefront live data={buildStoreSnapshot(db, { photos: true })} /> : notice("The store is closed right now", `Contact ${db.settings.name} to ask about hire.`);
  if (link) return <Storefront live={false} data={link} />;
  return notice("Open the full store link", "The address needs the complete link the company shared with you, including everything after the # sign.");
}
