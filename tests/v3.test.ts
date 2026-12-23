import { beforeEach, describe, expect, it } from "vitest";
import { ageBucket, netPromoter, pct, previousPeriod, REPORTS, type ReportFilter } from "@/lib/calculations/analytics";
import { availableFor, busyPeriods } from "@/lib/calculations/inventory";
import { dueReminders } from "@/lib/calculations/reminders";
import { freeInPeriod, rentalDays, rentalTotal } from "@/lib/calculations/rentals";
import { DOC_GROUPS, sampleDocument } from "@/lib/documents/designs";
import { visibleColumns } from "@/lib/pdf/render";
import { decodePayload, storeShareSchema, type StoreBookingPayload } from "@/lib/share";
import { buildStoreSnapshot } from "@/lib/store-snapshot";
import { docTemplateSchema } from "@/lib/validation/schemas";
import { DEFAULT_DOC_TEMPLATE } from "@/mock-data/defaults";
import { buildSeed } from "@/mock-data/seed";
import { saveMinutes } from "@/services/crm2";
import { saveClient } from "@/services/events";
import { saveExpense, saveTask } from "@/services/ops";
import { receiveBooking, saveStoreSettings, setBookingStatus, storeToken } from "@/services/rentals";
import { setRolePermissions } from "@/services/admin";
import { mutate, useDB } from "@/stores/db";
import type { DB } from "@/types";

const as = (id: string) => useDB.setState({ currentUserId: id });
const db = () => useDB.getState() as unknown as DB;
beforeEach(() => { useDB.setState(buildSeed() as never); as("u1"); });

describe("rental bookings", () => {
  const request = (over: Partial<StoreBookingPayload> = {}): StoreBookingPayload => ({ t: "store-booking", v: 1, token: db().settings.store.token, requestId: crypto.randomUUID(), lines: [{ itemId: "in10", qty: 3 }], from: "2027-06-10", to: "2027-06-12", company: "Acme Events", contactName: "", phone: "+91 98200 12345", email: "", deliveryAddress: "", note: "", at: new Date().toISOString(), ...over });
  beforeEach(() => { storeToken(); mutate((d) => { d.settings.store.maxDays = 30; }); });

  it("charges both the first and last day", () => {
    expect(rentalDays("2027-01-01", "2027-01-01")).toBe(1);
    expect(rentalTotal([{ qty: 2, rate: 500 }], "2027-01-01", "2027-01-03")).toBe(3000);
    expect(freeInPeriod(10, [{ from: "2027-01-01", to: "2027-01-02", qty: 4 }, { from: "2027-01-05", to: "2027-01-06", qty: 9 }], "2027-01-02", "2027-01-04")).toBe(6);
  });
  it("needs only a company and phone, and holds stock only once confirmed", () => {
    const before = availableFor(db(), "in10", "2027-06-10", "2027-06-12");
    expect(receiveBooking(request(), "store").ok).toBe(true);
    const b = db().rentalBookings[0];
    expect(b.lines[0].rate).toBe(db().inventory.find((i) => i.id === "in10")!.rentalRate);
    expect(availableFor(db(), "in10", "2027-06-10", "2027-06-12")).toBe(before);
    expect(setBookingStatus(b.id, "Confirmed").ok).toBe(true);
    expect(availableFor(db(), "in10", "2027-06-10", "2027-06-12")).toBe(before - 3);
    // A second request for the same dates can't be confirmed past the stock.
    expect(receiveBooking(request(), "store").ok).toBe(true);
    expect(setBookingStatus(db().rentalBookings[0].id, "Confirmed").ok).toBe(false);
    expect(setBookingStatus(b.id, "Returned").ok).toBe(false); // must go out first
  });
  it("refuses duplicates, replaced links, bad phones, unlisted items and a closed store", () => {
    const r = request();
    expect(receiveBooking(r, "store").ok).toBe(true);
    expect(receiveBooking(r, "store").ok).toBe(false);
    expect(receiveBooking(request({ phone: "call me" }), "store").ok).toBe(false);
    expect(receiveBooking(request({ lines: [{ itemId: "in7", qty: 1 }] }), "store").ok).toBe(false);
    expect(receiveBooking(request({ to: "2027-06-01" }), "store").ok).toBe(false);
    const old = request(); storeToken(true);
    expect(receiveBooking(old, "store").ok).toBe(false);
    saveStoreSettings({ enabled: false });
    expect(receiveBooking(request(), "store").ok).toBe(false);
  });
  it("shares nothing internal, and no stock figures when availability is off", () => {
    const on = buildStoreSnapshot(db(), { photos: false });
    expect(storeShareSchema.safeParse(on).success).toBe(true);
    expect(JSON.stringify(on)).not.toMatch(/Warehouse|CH-001|EVT-|Blue Lotus/);
    saveStoreSettings({ showAvailability: false, showPrices: false });
    for (const i of buildStoreSnapshot(db(), { photos: false }).items) { expect(i.stock).toBeUndefined(); expect(i.busy).toBeUndefined(); expect(i.rate).toBeUndefined(); }
    expect(Object.keys(busyPeriods(db(), "in1", "2020-01-01")[0]).sort()).toEqual(["from", "qty", "to"]);
  });
});

describe("permissions are enforced in services, not just hidden in the UI", () => {
  it("blocks a viewer from writing", () => {
    as("u6");
    const n = { c: db().clients.length, e: db().expenses.length };
    saveClient({ name: "X" } as never); saveExpense({ amount: 1 } as never);
    setRolePermissions("r_viewer", ["settings.manage"]);
    expect(db().clients.length).toBe(n.c); expect(db().expenses.length).toBe(n.e);
    expect(db().roles.find((r) => r.id === "r_viewer")!.permissions).not.toContain("settings.manage");
    expect(saveStoreSettings({ enabled: false }).ok).toBe(false);
    expect(setBookingStatus("rb2", "Confirmed").ok).toBe(false);
  });
});

describe("meeting minutes and tasks", () => {
  it("turns actions into one task each, versions the document and updates tasks on re-save", () => {
    const tasks = db().tasks.length;
    const input = { presentIds: ["u1"], guests: "", discussion: "Scope", decisions: ["Go"], actions: [{ id: "a", text: "Send plan", ownerId: "u3", due: "2027-01-05" }] };
    const r = saveMinutes("mt5", input);
    expect(r.ok && r.data.newTasks).toBe(1);
    const saved = db().meetings.find((m) => m.id === "mt5")!.record!;
    saveMinutes("mt5", { ...input, actions: [{ ...saved.actions[0], text: "Send final plan" }] });
    expect(db().tasks.length).toBe(tasks + 1);
    expect(db().tasks.find((t) => t.id === saved.actions[0].taskId)!.title).toBe("Send final plan");
    expect(db().meetings.find((m) => m.id === "mt5")!.record!.version).toBe(saved.version + 1);
    expect(saveMinutes("mt5", { ...input, discussion: "", decisions: [], actions: [] }).ok).toBe(false);
  });
  it("keeps the vendor on a task", () => {
    const t = db().tasks[0];
    saveTask({ ...t, vendorId: "v2" });
    expect(db().tasks.find((x) => x.id === t.id)!.vendorId).toBe("v2");
  });
});

describe("reminders", () => {
  it("fires the nearest reached reminder once per lead time and stops at the start", () => {
    const m = db().meetings.find((x) => x.status === "Scheduled")!;
    const start = new Date(`${m.date}T${m.start}:00`).getTime();
    const mine = (mins: number) => dueReminders(db(), start - mins * 60_000).filter((r) => r.key.startsWith(`rem:mt:${m.id}:`));
    expect(mine(2000)).toHaveLength(0);
    expect(mine(59)[0].key).toMatch(/:60$/);
    expect(mine(10)[0].key).toMatch(/:15$/);
    expect(mine(0)).toHaveLength(0);
  });
  it("uses the lead's own time, or the default", () => {
    const l = db().leads.find((x) => !["Won", "Lost"].includes(x.stage))!;
    const has = (time: string, now: string) => { mutate((d) => { const x = d.leads.find((y) => y.id === l.id)!; x.followUpAt = "2027-03-01"; x.followUpTime = time; }); return dueReminders(db(), new Date(`2027-03-01T${now}:00`).getTime()).some((r) => r.key.startsWith(`rem:lead:${l.id}`)); };
    expect(has("16:00", "14:59")).toBe(false);
    expect(has("16:00", "15:00")).toBe(true);
    expect(has("", "09:00")).toBe(true); // default 10:00, one hour before
  });
});

describe("document designs", () => {
  it("has a sample for every document type", () => {
    for (const k of DOC_GROUPS.flatMap((g) => g.kinds)) expect(sampleDocument(db(), k.kind), k.kind).toBeTruthy();
  });
  it("hides columns with their figures and alignment, but never the first", () => {
    const t = visibleColumns({ columns: ["#", "Item", "Rate"], rows: [["1", "Chair", "55"]], align: ["left", "left", "right"] }, ["#", "Item"]);
    expect(t).toMatchObject({ columns: ["#", "Rate"], rows: [["1", "55"]], align: ["left", "right"] });
  });
  it("accepts only known options and colours", () => {
    expect(docTemplateSchema.safeParse(DEFAULT_DOC_TEMPLATE).success).toBe(true);
    expect(docTemplateSchema.partial().safeParse({ headerColor: "red" }).success).toBe(false);
  });
});

describe("reports", () => {
  const all: ReportFilter = { from: "", to: "", typeId: "", eventId: "" };
  it("every report runs on real data and fills every column", () => {
    for (const f of [all, { ...all, from: "2026-12-01", to: "2026-12-31" }, { ...all, typeId: "none" }]) for (const r of REPORTS) {
      const out = r.run(db(), f);
      for (const k of out.kpis) expect(Number.isFinite(k.value), `${r.id} ${k.label}`).toBe(true);
      for (const row of out.rows) for (const c of out.columns) expect(row[c.key], `${r.id}.${c.key}`).toBeDefined();
    }
  });
  it("reconciles: cash in equals receipts, GST equals tax on issued invoices", () => {
    const kpi = (id: string, label: string) => REPORTS.find((r) => r.id === id)!.run(db(), all).kpis.find((k) => k.label === label)!.value;
    expect(kpi("cashflow", "Money in")).toBe(db().payments.filter((p) => p.direction === "in").reduce((s, p) => s + p.amount, 0));
    const tax = db().invoices.filter((i) => i.status === "Issued" && i.type !== "Proforma").reduce((s, i) => s + (i.type === "Credit Note" ? -1 : 1) * Math.abs(i.tax), 0);
    expect(kpi("gst", "GST charged")).toBe(tax);
  });
  it("helpers", () => {
    expect(pct(1, 3)).toBe(33.3); expect(pct(1, 0)).toBe(0);
    expect(netPromoter([10, 9, 7, 3])).toBe(25);
    expect(ageBucket("2027-01-10", "2027-01-10")).toBe("Not due"); expect(ageBucket("2027-01-01", "2027-02-01")).toBe("31 to 60 days");
    expect(previousPeriod({ ...all, from: "2027-01-01", to: "2027-01-31" })).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
  });
});

describe("share links", () => {
  it("refuses a small link that unpacks to something huge", async () => {
    const packed = new Uint8Array(await new Response(new Blob([new Uint8Array(5_000_000)]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
    await expect(decodePayload("z" + Buffer.from(packed).toString("base64url"))).rejects.toThrow(/too large/);
  });
});
