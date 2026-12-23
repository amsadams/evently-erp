"use client";
import * as React from "react";
import { ImagePlus, Pencil, Trash2 } from "lucide-react";
import { useDB } from "@/stores/db";
import { openEdit } from "@/stores/ui";
import { setItemImage, setStoreListing } from "@/services/rentals";
import { compressPhoto } from "@/lib/image";
import { money } from "@/lib/formatting";
import { Button, Card } from "@/components/ui/primitives";
import { toast } from "@/components/ui/overlays";
import { ItemPicture } from "./item-art";
import { StoreLinkCard } from "./store-link-card";

/** Choose which stock the public store lists, and give items photos. */
export function ListingTab({ canWrite, admin }: { canWrite: boolean; admin: boolean }) {
  const items = useDB((s) => s.inventory);
  const input = React.useRef<HTMLInputElement>(null);
  const [target, setTarget] = React.useState("");
  const upload = async (f?: File) => {
    if (!f || !target) return;
    try {
      const r = setItemImage(target, await compressPhoto(f));
      if (r.ok) toast.success("Photo added"); else toast.error("Photo not added", r.error);
    } catch (e) { toast.error("Photo not added", (e as Error).message); }
  };
  return (
    <div className="space-y-4">
      <StoreLinkCard canShare={canWrite} canRotate={admin} />
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Item photo" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
      <Card><ul className="divide-y divide-line">{items.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <ItemPicture item={i} className="h-14 w-[4.5rem] shrink-0 rounded bg-canvas p-1" />
          <div className="min-w-0 flex-1 basis-40"><p className="truncate text-sm font-semibold">{i.name}</p><p className="text-xs text-muted">{i.category}, {i.rentalRate ? `${money(i.rentalRate)} a day` : "no daily rate"}</p></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-primary" disabled={!canWrite} checked={!!i.storeListed} aria-label={`List ${i.name}`} onChange={(e) => setStoreListing(i.id, e.target.checked)} />Listed</label>
          {canWrite && <div className="flex gap-1">
            <Button size="sm" variant="outline" onClick={() => { setTarget(i.id); input.current?.click(); }}><ImagePlus className="h-3.5 w-3.5" />{i.image ? "Change photo" : "Add photo"}</Button>
            {i.image && <Button size="sm" variant="ghost" aria-label={`Remove photo of ${i.name}`} onClick={() => setItemImage(i.id, undefined)}><Trash2 className="h-3.5 w-3.5" /></Button>}
            <Button size="sm" variant="ghost" aria-label={`Edit ${i.name}`} onClick={() => openEdit("inventory", i.id)}><Pencil className="h-3.5 w-3.5" /></Button>
          </div>}
        </li>))}</ul></Card>
    </div>
  );
}
