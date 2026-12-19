"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as React from "react";
import { Plus } from "lucide-react";
import { z } from "zod";
import { useDB } from "@/stores/db";
import { useCurrentUser } from "@/hooks/use-app";
import { saveVenue } from "@/services/crm2";
import { fmtDate, money } from "@/lib/formatting";
import { BackLink, PageHeader } from "@/components/layout/page-header";
import { DataTable } from "@/components/tables/data-table";
import { Badge, Button, StatusBadge } from "@/components/ui/primitives";
import { FormDialog } from "@/components/forms/form-dialog";
import { toast } from "@/components/ui/overlays";
import type { DB, Venue } from "@/types";

export default function VenuesPage() {
  const db = useDB() as unknown as DB;
  const { can } = useCurrentUser();
  const [edit, setEdit] = React.useState<Partial<Venue> | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const next = (v: Venue) => db.events.filter((e) => e.venue === v.name && e.endDate >= today && e.status !== "Cancelled").sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  return (
    <>
      <BackLink href="/masters">Masters</BackLink>
      <PageHeader title="Venue master" description="Venues you work with — capacity, halls, contacts and indicative rates. Event bookings on the same venue and dates are flagged as clashes."
        actions={can("events.write") && <Button onClick={() => setEdit({ active: true, halls: [] })}><Plus className="h-4 w-4" />Add venue</Button>} />
      <DataTable data={db.venues} csvName="venues" onRowClick={(v) => setEdit(v)} searchText={(v) => `${v.name} ${v.city} ${v.halls.join(" ")}`}
        filters={[{ key: "city", label: "City", options: [...new Set(db.venues.map((v) => v.city))], get: (v) => v.city }]}
        columns={[
          { accessorKey: "name", header: "Venue", cell: ({ row: { original: v } }) => <div><p className="font-medium">{v.name}</p><p className="text-xs text-muted">{v.halls.join(" · ")}</p></div> },
          { accessorKey: "city", header: "City" }, { accessorKey: "capacity", header: "Capacity", cell: ({ row }) => row.original.capacity.toLocaleString("en-IN") },
          { accessorKey: "rate", header: "Indicative rate / day", cell: ({ row }) => <span className="tabular-nums">{money(row.original.rate)}</span> },
          { id: "events", accessorFn: (v) => db.events.filter((e) => e.venue === v.name).length, header: "Events" },
          { id: "next", accessorFn: (v) => next(v)?.startDate ?? "", header: "Next booking", cell: ({ row }) => { const e = next(row.original); return e ? <span className="text-xs">{fmtDate(e.startDate)} · {e.ref}</span> : <span className="text-xs text-muted">—</span>; } },
          { accessorKey: "contactName", header: "Contact", cell: ({ row }) => <span className="text-xs">{row.original.contactName}<br /><span className="text-muted">{row.original.phone}</span></span> },
          { accessorKey: "active", header: "Status", cell: ({ row }) => row.original.active ? <StatusBadge status="Active" /> : <Badge>Inactive</Badge> },
        ]} />
      <FormDialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title={edit?.id ? "Edit venue" : "Add venue"} size="lg"
        schema={z.object({ name: z.string().min(2, "Name is required"), city: z.string().min(2, "City is required"), address: z.string().optional(), capacity: z.number().int().min(0), halls: z.string().optional(), rate: z.number().int().min(0), contactName: z.string().optional(), phone: z.string().optional(), email: z.string().optional(), notes: z.string().optional(), active: z.boolean().optional() })}
        fields={[{ name: "name", label: "Venue name", required: true }, { name: "city", label: "City", required: true }, { name: "address", label: "Address", span: 2 }, { name: "capacity", label: "Max capacity", type: "number", min: 0 }, { name: "rate", label: "Indicative rate / day", type: "money" },
          { name: "halls", label: "Halls / areas (comma separated)", span: 2 }, { name: "contactName", label: "Contact person" }, { name: "phone", label: "Phone" }, { name: "email", label: "Email" }, { name: "active", label: "Active", type: "checkbox" }, { name: "notes", label: "Notes (access, restrictions, curfew…)", type: "textarea" }]}
        defaultValues={{ name: edit?.name ?? "", city: edit?.city ?? "", address: edit?.address ?? "", capacity: edit?.capacity ?? 0, halls: (edit?.halls ?? []).join(", "), rate: edit?.rate ?? 0, contactName: edit?.contactName ?? "", phone: edit?.phone ?? "", email: edit?.email ?? "", notes: edit?.notes ?? "", active: edit?.active ?? true }}
        onSubmit={(v: any) => { const r = saveVenue({ ...v, id: edit?.id, halls: (v.halls ?? "").split(",").map((x: string) => x.trim()).filter(Boolean), address: v.address ?? "", contactName: v.contactName ?? "", phone: v.phone ?? "", email: v.email ?? "", notes: v.notes ?? "" }); if (!r.ok) return r.error; toast.success("Venue saved"); }} />
    </>
  );
}
