"use client";
import * as React from "react";
import { Copy, ExternalLink, RefreshCw } from "lucide-react";
import { useDB } from "@/stores/db";
import { appOrigin, encodePayload, MAX_LINK_LENGTH } from "@/lib/share";
import { buildStoreSnapshot } from "@/lib/store-snapshot";
import { storeToken } from "@/services/rentals";
import { Alert, Button, Card, CardHeader } from "@/components/ui/primitives";
import { confirm, toast } from "@/components/ui/overlays";
import type { DB } from "@/types";

/** Creates the public store link. The link carries the catalogue and free dates, so a new copy is needed when stock changes. */
export function StoreLinkCard({ canShare, canRotate }: { canShare: boolean; canRotate: boolean }) {
  const store = useDB((s) => s.settings.store);
  const listed = useDB((s) => s.inventory.filter((i) => i.storeListed).length);
  const make = async (): Promise<string | null> => {
    const t = storeToken();
    if (!t.ok) { toast.error("Link not created", t.error); return null; }
    const db = useDB.getState() as unknown as DB;
    const code = await encodePayload(buildStoreSnapshot(db, { photos: false }));
    if (code.length > MAX_LINK_LENGTH) { toast.error("Too many items for one link", "List fewer items or shorten their descriptions."); return null; }
    return `${appOrigin(db.settings.sharing.publicBaseUrl)}/store#d=${code}`;
  };
  const copy = async () => { const url = await make(); if (!url) return; try { await navigator.clipboard.writeText(url); toast.success("Store link copied", "It shows stock as of now."); } catch { toast.error("Copy failed", "Open the store and copy its address instead."); } };
  const open = async () => { const w = window.open("", "_blank"); const url = await make(); if (!w) return; if (url) { w.opener = null; w.location.href = url; } else w.close(); };
  return (
    <Card>
      <CardHeader title="Public store link" description={`${listed} item${listed === 1 ? "" : "s"} listed`} />
      <div className="space-y-3 p-4">
        {!store.enabled && <Alert tone="warning">The store is switched off, so booking requests are refused.</Alert>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={copy} disabled={!canShare || !store.enabled}><Copy className="h-4 w-4" />Copy store link</Button>
          <Button variant="outline" onClick={open} disabled={!canShare || !store.enabled}><ExternalLink className="h-4 w-4" />Open store</Button>
          {canRotate && <Button variant="ghost" onClick={async () => { if (await confirm({ title: "Replace the store link?", message: "Requests made from every link shared so far will be refused. You'll need to share the new link again.", confirmLabel: "Replace link", danger: true })) { const r = storeToken(true); if (r.ok) toast.success("Link replaced", "Copy and share the new one."); else toast.error("Not replaced", r.error); } }}><RefreshCw className="h-4 w-4" />Replace link</Button>}
        </div>
        <p className="text-xs text-muted">On other devices the link shows stock as it was when you copied it, with drawings in place of uploaded photos. Copy a fresh link after big changes. You always see a warning if a request can&apos;t be covered.</p>
      </div>
    </Card>
  );
}
