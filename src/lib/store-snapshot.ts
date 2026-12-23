import type { DB } from "@/types";
import { busyPeriods, usableStock } from "@/lib/calculations/inventory";
import { todayISO } from "@/lib/formatting";
import type { StoreSharePayload } from "@/lib/share";

/**
 * What the public may see of the stock house. Costs, locations, SKUs, vendors, events and clients never leave the workspace,
 * and stock figures are left out completely (not just hidden) when availability is switched off.
 * Photos are included only for the same-device view: they are too large to travel inside a link.
 */
export function buildStoreSnapshot(db: DB, opts: { photos: boolean }): StoreSharePayload {
  const { store: s, name, phone, email } = db.settings;
  return {
    t: "store", v: 1, token: s.token, asOf: new Date().toISOString(),
    company: { name: name.slice(0, 120), phone: phone.slice(0, 40), email: email.slice(0, 120) },
    store: { title: s.title.slice(0, 80), tagline: s.tagline.slice(0, 200), accent: s.accent, terms: s.terms.slice(0, 1000), minNoticeDays: s.minNoticeDays, maxDays: s.maxDays, showPrices: s.showPrices, showAvailability: s.showAvailability },
    items: db.inventory.filter((i) => i.storeListed).slice(0, 300).map((i) => ({
      id: i.id, name: i.name.slice(0, 120), category: i.category.slice(0, 60), unit: i.unit.slice(0, 20), description: (i.description ?? "").slice(0, 400),
      ...(s.showPrices ? { rate: i.rentalRate } : {}),
      ...(s.showAvailability ? { stock: usableStock(i), busy: busyPeriods(db, i.id, todayISO()).slice(0, 200) } : {}),
      ...(opts.photos && i.image ? { image: i.image } : {}),
    })),
  };
}
