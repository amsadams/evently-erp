"use client";
import * as React from "react";
import Link from "next/link";
import { BadgePercent, Boxes, Building2, Layers, MapPin, Network, Receipt, Ruler, Store, Tags, UserCog, Users } from "lucide-react";
import { useDB } from "@/stores/db";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/primitives";

export default function MastersPage() {
  const db = useDB();
  const items = [
    { href: "/clients", label: "Client master", desc: "Individuals & companies, contacts, GSTIN, price list", icon: Users, count: db.clients.filter((c) => !c.archived).length },
    { href: "/vendors", label: "Vendor master", desc: "Suppliers, services, bank details, compliance", icon: Store, count: db.vendors.length },
    { href: "/masters/venues", label: "Venue master", desc: "Venues, halls, capacity and rates", icon: MapPin, count: db.venues.length },
    { href: "/inventory", label: "Rental props & inventory", desc: "Furniture, décor, AV and rental items", icon: Boxes, count: db.inventory.length },
    { href: "/settings?tab=staff", label: "Staff master", desc: "Accounts, roles, departments", icon: UserCog, count: db.users.length },
    { href: "/settings?tab=catalogue", label: "Service catalogue", desc: "Company selling items and event types", icon: Layers, count: db.catalogue.filter((c) => c.scope === "company").length },
    { href: "/settings?tab=pricing", label: "Price lists", desc: "Sales, special and custom contract pricing", icon: BadgePercent, count: db.priceLists.length },
    { href: "/departments", label: "Departments", desc: "Delivery departments and ordering", icon: Network, count: db.departments.length },
    { href: "/settings?tab=numbering", label: "Tax & numbering", desc: "GST rates, document series", icon: Receipt, count: db.settings.taxRates.length },
    { href: "/settings?tab=catalogue", label: "Units & vendor categories", desc: "Units of measure and supplier categories", icon: Ruler, count: db.settings.units.length + db.settings.vendorCategories.length },
    { href: "/settings?tab=company", label: "Company profile", desc: "Legal details, bank, terms", icon: Building2, count: 1 },
    { href: "/incentives", label: "Incentive rules", desc: "Lead conversion incentive slabs", icon: Tags, count: db.incentiveRules.length },
  ];
  return (
    <>
      <PageHeader title="Masters" description="Reference data that every transaction uses. Keep it clean: registers, ledgers and documents are built from it." />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((i) => (
          <Link key={i.label} href={i.href}>
            <Card className="flex h-full items-start gap-3 p-4 transition-shadow hover:shadow-md">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary"><i.icon className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1"><p className="font-semibold">{i.label}</p><p className="text-xs text-muted">{i.desc}</p></div>
              <span className="text-lg font-semibold tabular-nums text-muted">{i.count}</span>
            </Card>
          </Link>
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Link href="/registers"><Card className="p-4 hover:shadow-md"><p className="font-semibold">Registers →</p><p className="text-xs text-muted">Chronological books: enquiries, bookings, sales, receipts, purchases, stock, attendance, incentives…</p></Card></Link>
        <Link href="/ledgers"><Card className="p-4 hover:shadow-md"><p className="font-semibold">Ledgers →</p><p className="text-xs text-muted">Running-balance statements per client, vendor, rental item, event and cash/bank.</p></Card></Link>
      </div>
    </>
  );
}
