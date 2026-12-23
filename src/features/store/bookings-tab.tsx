"use client";
import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { MessageCircle, Phone } from "lucide-react";
import { useDB } from "@/stores/db";
import { BOOKING_FLOW, bookingShortages, setBookingStatus } from "@/services/rentals";
import { bookingTotal, rentalDays } from "@/lib/calculations/rentals";
import { fmtDate, fmtDateTime, money } from "@/lib/formatting";
import { DataTable } from "@/components/tables/data-table";
import { confirm, Sheet, toast } from "@/components/ui/overlays";
import { Alert, Button, Field, StatusBadge, Textarea } from "@/components/ui/primitives";
import { RENTAL_BOOKING_STATUSES, type DB, type RentalBooking, type RentalBookingStatus } from "@/types";

const VERB: Record<RentalBookingStatus, string> = { New: "Reopen", Confirmed: "Confirm booking", Out: "Mark as sent out", Returned: "Mark as returned", Declined: "Decline", Cancelled: "Cancel booking" };

/** Rental requests from the public store: check stock, confirm, send out, return. */
export function BookingsTab({ canWrite }: { canWrite: boolean }) {
  const db = useDB() as unknown as DB;
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [note, setNote] = React.useState("");
  const b = db.rentalBookings.find((x) => x.id === openId);
  React.useEffect(() => setNote(""), [openId]);
  const shortages = b && b.status === "New" ? bookingShortages(db, b) : [];
  const digits = (b?.phone ?? "").replace(/[^\d]/g, "");

  const act = async (status: RentalBookingStatus) => {
    if (!b) return;
    const negative = status === "Declined" || status === "Cancelled";
    if (negative && !(await confirm({ title: `${VERB[status]}?`, message: `${b.ref} for ${b.company} will be closed and its stock released.`, confirmLabel: VERB[status], danger: true }))) return;
    const r = setBookingStatus(b.id, status, note);
    if (r.ok) toast.success(`${b.ref} is now ${status.toLowerCase()}`); else toast.error("Not updated", r.error);
  };
  const cols: ColumnDef<RentalBooking, unknown>[] = [
    { accessorKey: "company", header: "Company", cell: ({ row: { original: x } }) => <div><p className="font-medium">{x.company}</p><p className="text-xs text-muted">{x.ref}, {x.phone}</p></div> },
    { accessorKey: "from", header: "Dates", cell: ({ row: { original: x } }) => <span className="whitespace-nowrap">{fmtDate(x.from, "dd MMM")} to {fmtDate(x.to, "dd MMM")}</span> },
    { id: "items", header: "Items", accessorFn: (x) => x.lines.map((l) => `${l.qty} ${l.name}`).join(", "), cell: ({ getValue }) => <span className="line-clamp-2 min-w-40">{String(getValue())}</span> },
    { id: "total", header: "Value", accessorFn: (x) => bookingTotal(x), cell: ({ row }) => <span className="tabular-nums">{money(bookingTotal(row.original))}</span> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];
  return (
    <>
      <DataTable data={db.rentalBookings} columns={cols} csvName="rental-bookings" onRowClick={(x) => setOpenId(x.id)} searchText={(x) => `${x.company} ${x.contactName} ${x.phone} ${x.ref}`}
        filters={[{ key: "status", label: "Status", options: [...RENTAL_BOOKING_STATUSES], get: (x) => x.status }]} empty={{ title: "No rental requests yet", description: "Share the store link from the Store listing tab." }} />
      <Sheet open={!!b} onOpenChange={(o) => !o && setOpenId(null)} title={b?.company ?? ""} description={b ? `${b.ref}, received ${fmtDateTime(b.createdAt)}` : ""}
        footer={b && canWrite && BOOKING_FLOW[b.status].length > 0 ? <div className="flex w-full flex-wrap justify-end gap-2">{[...BOOKING_FLOW[b.status]].reverse().map((s) => <Button key={s} variant={s === "Declined" || s === "Cancelled" ? "outline" : "primary"} disabled={s === "Confirmed" && shortages.length > 0} onClick={() => act(s)}>{VERB[s]}</Button>)}</div> : undefined}>
        {b && <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2"><StatusBadge status={b.status} /><span>{fmtDate(b.from)} to {fmtDate(b.to)}, {rentalDays(b.from, b.to)} day{rentalDays(b.from, b.to) > 1 ? "s" : ""}</span></div>
          <div className="flex gap-2"><a className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-line font-medium hover:bg-subtle" href={`tel:${b.phone.replace(/[^\d+]/g, "")}`}><Phone className="h-4 w-4" />Call</a>
            <a className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-line font-medium hover:bg-subtle" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${digits}`}><MessageCircle className="h-4 w-4" />WhatsApp</a></div>
          {shortages.length > 0 && <Alert tone="danger" title="Not enough stock for these dates"><ul className="list-disc pl-4">{shortages.map((s) => <li key={s}>{s}</li>)}</ul></Alert>}
          <ul className="divide-y divide-line border-y border-line">{b.lines.map((l) => <li key={l.itemId} className="flex justify-between gap-3 py-2"><span>{l.qty} {l.unit} {l.name}</span><span className="tabular-nums text-muted">{money(l.rate * l.qty)} a day</span></li>)}</ul>
          <p className="flex justify-between font-semibold"><span>Total before tax</span><span className="tabular-nums">{money(bookingTotal(b))}</span></p>
          <dl className="space-y-1.5">{([["Contact", b.contactName], ["Phone", b.phone], ["Email", b.email], ["Deliver to", b.deliveryAddress], ["Their note", b.note], ["Staff note", b.staffNote]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex gap-3"><dt className="w-20 shrink-0 text-muted">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}</dl>
          {b.decidedBy && <p className="text-xs text-muted">{b.status} by {db.users.find((u) => u.id === b.decidedBy)?.name} on {fmtDateTime(b.decidedAt)}</p>}
          {canWrite && BOOKING_FLOW[b.status].length > 0 && <Field label="Staff note (saved with the next step)"><Textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></Field>}
        </div>}
      </Sheet>
    </>
  );
}
