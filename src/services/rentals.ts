import { addDays } from "date-fns";
import type { DB, RentalBooking, RentalBookingStatus, StoreSettings } from "@/types";
import { mutate, useDB } from "@/stores/db";
import { randomHex } from "@/lib/auth/crypto";
import { uid } from "@/lib/utils";
import { toISODate, todayISO } from "@/lib/formatting";
import { availableFor, bookedQty } from "@/lib/calculations/inventory";
import { rentalDays } from "@/lib/calculations/rentals";
import { storeBookingSchema, type StoreBookingPayload } from "@/lib/share";
import { authorize, logAudit, nextNumber, notify } from "./core";
import { fail, ok, type Result } from "./events";

/** Which status can follow which. Stock is held in Confirmed and Out. */
export const BOOKING_FLOW: Record<RentalBookingStatus, RentalBookingStatus[]> = {
  New: ["Confirmed", "Declined"], Confirmed: ["Out", "Cancelled"], Out: ["Returned"], Returned: [], Declined: [], Cancelled: [],
};

/** Names of items that can't be covered for the booking's dates. */
export function bookingShortages(db: DB, b: Pick<RentalBooking, "id" | "lines" | "from" | "to">): string[] {
  return [...new Set(b.lines.map((l) => l.itemId))].flatMap((itemId) => {
    const need = bookedQty(b as RentalBooking, itemId);
    const free = availableFor(db, itemId, b.from, b.to, undefined, b.id);
    const item = db.inventory.find((i) => i.id === itemId);
    return !item ? [`${b.lines.find((l) => l.itemId === itemId)?.name}: no longer in stock`] : need > free ? [`${item.name}: ${need} requested, ${free} free`] : [];
  });
}

export function saveStoreSettings(patch: Partial<StoreSettings>): Result {
  const denied = authorize("settings.manage"); if (denied) return fail(denied);
  if (patch.title !== undefined && !patch.title.trim()) return fail("Give the store a name.");
  if (patch.accent !== undefined && !/^#[0-9a-fA-F]{6}$/.test(patch.accent)) return fail("Use a six-digit colour such as #0F5C4D.");
  mutate((d) => { Object.assign(d.settings.store, patch); logAudit(d, "Updated", "Settings", "store", "Rental store settings updated"); });
  return ok(undefined);
}

/** Returns the store's link token, creating it on first use. Rotating it makes every earlier link stop working. */
export function storeToken(rotate = false): Result<string> {
  const current = useDB.getState().settings.store.token;
  if (current && !rotate) return ok(current);
  const denied = authorize(rotate ? "settings.manage" : "inventory.write"); if (denied) return fail(denied);
  const token = randomHex(12);
  mutate((d) => { d.settings.store.token = token; logAudit(d, rotate ? "Revoked" : "Created", "Settings", "store", rotate ? "Rental store link replaced; earlier links no longer accepted" : "Rental store link created"); });
  return ok(token);
}

export function setStoreListing(itemId: string, listed: boolean) {
  if (authorize("inventory.write")) return;
  mutate((d) => { const i = d.inventory.find((x) => x.id === itemId); if (i) { i.storeListed = listed; logAudit(d, "Updated", "Inventory", itemId, `${i.name} ${listed ? "listed in" : "removed from"} the rental store`); } });
}

export function setItemImage(itemId: string, image: string | undefined): Result {
  const denied = authorize("inventory.write"); if (denied) return fail(denied);
  if (image && !/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(image)) return fail("Use a JPG, PNG or WebP photo.");
  if (image && image.length > 160_000) return fail("That photo is still too large after compression.");
  mutate((d) => { const i = d.inventory.find((x) => x.id === itemId); if (i) i.image = image; });
  return ok(undefined);
}

/**
 * A booking request from the public store. No sign-in is involved, so nothing from the visitor is trusted: the payload is
 * re-validated, and names, units and rates always come from the inventory. It is saved as "New" and holds no stock until confirmed.
 */
export function receiveBooking(raw: StoreBookingPayload, via: "store" | "imported"): Result<{ ref: string }> {
  if (via === "imported") { const denied = authorize("inventory.write"); if (denied) return fail(denied); }
  const parsed = storeBookingSchema.safeParse(raw);
  if (!parsed.success) return fail("The booking request is incomplete.");
  const p = parsed.data;
  let err = ""; let ref = "";
  mutate((d) => {
    const s = d.settings.store;
    if (!s.enabled) { err = "The rental store isn't taking bookings right now."; return; }
    if (!s.token || p.token !== s.token) { err = "This store link was replaced. Ask for the current one."; return; }
    if (d.rentalBookings.some((b) => b.requestId === p.requestId)) { err = "This booking request was already received."; return; }
    if (p.to < p.from) { err = "The return date must be on or after the start date."; return; }
    if (via === "store" && p.from < toISODate(addDays(new Date(), s.minNoticeDays))) { err = `Bookings need at least ${s.minNoticeDays} day(s) notice.`; return; }
    if (rentalDays(p.from, p.to) > s.maxDays) { err = `Bookings can be up to ${s.maxDays} days.`; return; }
    const qty = new Map<string, number>();
    for (const l of p.lines) qty.set(l.itemId, (qty.get(l.itemId) ?? 0) + l.qty);
    const lines: RentalBooking["lines"] = [];
    for (const [itemId, n] of qty) {
      const it = d.inventory.find((i) => i.id === itemId && i.storeListed);
      if (!it) { err = "An item in this request is no longer available for hire."; return; }
      lines.push({ itemId, qty: n, name: it.name, unit: it.unit, rate: it.rentalRate });
    }
    ref = nextNumber(d, "rental");
    const b: RentalBooking = {
      id: uid("rb"), ref, requestId: p.requestId, status: "New", lines, from: p.from, to: p.to, company: p.company.trim(), contactName: p.contactName.trim(), phone: p.phone.trim(),
      email: p.email.trim(), deliveryAddress: p.deliveryAddress.trim(), note: p.note.trim(), createdAt: new Date().toISOString(), via, staffNote: "",
    };
    d.rentalBookings.unshift(b);
    if (via === "imported") logAudit(d, "Received", "Rental booking", b.id, `Rental request ${ref} from ${b.company}`);
    notify(d, { type: "rental", severity: "warning", title: `Rental request ${ref}: ${b.company}`, body: `${lines.length} item(s), ${b.from} to ${b.to}. Call ${b.phone} to confirm.`, link: "/inventory?tab=bookings", dedupeKey: `rb:${p.requestId}` });
  });
  return err ? fail(err) : ok({ ref });
}

export function setBookingStatus(id: string, status: RentalBookingStatus, note = ""): Result {
  const denied = authorize("inventory.write"); if (denied) return fail(denied);
  let err = "";
  mutate((d) => {
    const b = d.rentalBookings.find((x) => x.id === id); if (!b) { err = "Booking not found."; return; }
    if (!BOOKING_FLOW[b.status].includes(status)) { err = `A ${b.status.toLowerCase()} booking can't become ${status.toLowerCase()}.`; return; }
    if (status === "Confirmed") {
      if (b.to < todayISO()) { err = "These dates have passed."; return; }
      const short = bookingShortages(d as unknown as DB, b as RentalBooking);
      if (short.length) { err = `Not enough stock. ${short.join("; ")}`; return; }
    }
    b.status = status; b.decidedBy = d.currentUserId; b.decidedAt = new Date().toISOString();
    if (note.trim()) b.staffNote = note.trim().slice(0, 500);
    if (status === "Out" || status === "Returned") for (const l of b.lines) d.movements.unshift({ id: uid("sm"), itemId: l.itemId, type: status === "Out" ? "Dispatch" : "Return", qty: l.qty, at: new Date().toISOString(), note: `Rental ${b.ref} · ${b.company}`, byUserId: d.currentUserId });
    logAudit(d, status, "Rental booking", id, `Rental ${b.ref} (${b.company}) marked ${status}`);
  });
  return err ? fail(err) : ok(undefined);
}
