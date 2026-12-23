import type { DB, InventoryItem, RentalBooking, StockAllocation } from "@/types";

/** Units still held by an allocation (reserved, not yet returned, damaged or written off). */
export const held = (a: StockAllocation) => Math.max(0, a.reserved - a.returned - a.damaged - a.missing);

const overlaps = (a: { from: string; to: string }, from: string, to: string) => a.from <= to && a.to >= from;

/** Rental bookings that hold stock: a new request does not, until staff confirm it. */
const holdsStock = (b: RentalBooking) => b.status === "Confirmed" || b.status === "Out";
export const bookedQty = (b: RentalBooking, itemId: string) => b.lines.filter((l) => l.itemId === itemId).reduce((s, l) => s + l.qty, 0);

/** Periods and quantities already committed for an item (events and confirmed rentals). Carries no client or event details. */
export function busyPeriods(db: DB, itemId: string, fromDate: string): { from: string; to: string; qty: number }[] {
  return [
    ...db.allocations.filter((a) => a.itemId === itemId && a.to >= fromDate).map((a) => ({ from: a.from, to: a.to, qty: held(a) })),
    ...(db.rentalBookings ?? []).filter((b) => holdsStock(b) && b.to >= fromDate).map((b) => ({ from: b.from, to: b.to, qty: bookedQty(b, itemId) })),
  ].filter((p) => p.qty > 0);
}

export function usableStock(item: InventoryItem) {
  return Math.max(0, item.total - item.damaged - item.unavailable);
}

/** Available quantity for a period, optionally ignoring one allocation (when editing it). */
export function availableFor(db: DB, itemId: string, from: string, to: string, ignoreAllocationId?: string, ignoreBookingId?: string): number {
  const item = db.inventory.find((i) => i.id === itemId);
  if (!item) return 0;
  const holds = db.allocations
    .filter((a) => a.itemId === itemId && a.id !== ignoreAllocationId && overlaps(a, from, to))
    .reduce((s, a) => s + held(a), 0);
  const rentals = (db.rentalBookings ?? []).filter((b) => b.id !== ignoreBookingId && holdsStock(b) && overlaps(b, from, to)).reduce((s, b) => s + bookedQty(b, itemId), 0);
  return Math.max(0, usableStock(item) - holds - rentals);
}

/** Current (today) stock position across all allocations. */
export function stockSummary(db: DB, item: InventoryItem) {
  const allocs = db.allocations.filter((a) => a.itemId === item.id);
  const rented = (status: RentalBooking["status"]) => (db.rentalBookings ?? []).filter((b) => b.status === status).reduce((s, b) => s + bookedQty(b, item.id), 0);
  const reserved = allocs.reduce((s, a) => s + Math.max(0, a.reserved - a.dispatched), 0) + rented("Confirmed");
  const dispatched = allocs.reduce((s, a) => s + Math.max(0, a.dispatched - a.returned - a.damaged - a.missing), 0) + rented("Out");
  const available = Math.max(0, usableStock(item) - reserved - dispatched);
  return { total: item.total, reserved, dispatched, damaged: item.damaged, unavailable: item.unavailable, available, lowStock: available <= item.reorderLevel };
}
