import { describe, expect, it } from "vitest";
import { haversine, nearestOffice } from "@/services/attendance";
import { computeIncentive, priceFor } from "@/services/crm2";
import { decodePayload, encodePayload, quoteResponseSchema } from "@/lib/share";
import { passwordProblems, pbkdf2, safeEqual } from "@/lib/auth/crypto";
import { buildIcs } from "@/lib/ics";
import { buildSeed } from "@/mock-data/seed";
import { DEMO_PASSWORD } from "@/mock-data/seed-extra";
import type { IncentiveRule } from "@/types";

describe("attendance geofence", () => {
  it("measures distance and finds the nearest office", () => {
    const db = buildSeed();
    const hq = db.settings.attendance.offices[0];
    expect(haversine(hq, hq)).toBe(0);
    const near = nearestOffice({ lat: hq.lat + 0.001, lng: hq.lng }, db.settings.attendance.offices)!;
    expect(near.office.id).toBe(hq.id);
    expect(near.distance).toBeGreaterThan(100);
    expect(near.distance).toBeLessThan(120); // ~111 m per 0.001° latitude
  });
});

describe("incentives", () => {
  const rule: IncentiveRule = { id: "r", name: "1%", active: true, eventTypeIds: [], basis: "percent", value: 1, minBookingValue: 500000_00, cap: 50000_00, trigger: "booking" };
  it("applies minimum, percentage and cap", () => {
    expect(computeIncentive(rule, 400000_00)).toBe(0);
    expect(computeIncentive(rule, 1000000_00)).toBe(10000_00);
    expect(computeIncentive(rule, 9000000_00)).toBe(50000_00);
    expect(computeIncentive({ ...rule, basis: "fixed", value: 7500_00, cap: 0, minBookingValue: 0 }, 1)).toBe(7500_00);
  });
});

describe("price lists", () => {
  it("uses custom overrides first, then the % adjustment", () => {
    const db = buildSeed();
    const item = db.catalogue.find((c) => c.scope === "company")!;
    expect(priceFor(db, "pl_std", item)).toMatchObject({ rate: item.rate, source: "standard" });
    expect(priceFor(db, "pl_special", item).rate).toBe(Math.round(item.rate * 0.92));
    const corp = db.priceLists.find((p) => p.id === "pl_corp")!;
    expect(priceFor(db, "pl_corp", item)).toMatchObject({ rate: corp.overrides[0].rate, source: "custom" });
  });
});

describe("share links", () => {
  it("round-trips and validates a response payload", async () => {
    const payload = { t: "quote-response", v: 1, token: "abc", quoteId: "q1", version: 2, ref: "QT/1", decision: "Accepted", name: "Asha", remarks: "Looks great", lineRemarks: [], at: new Date().toISOString() };
    const enc = await encodePayload(payload);
    expect(enc.length).toBeLessThan(400);
    const dec = await decodePayload(enc);
    expect(quoteResponseSchema.parse(dec)).toEqual(payload);
    await expect(decodePayload("x" + enc.slice(1))).rejects.toThrow();
    expect(quoteResponseSchema.safeParse({ ...payload, decision: "Hacked" }).success).toBe(false);
  });
});

describe("security helpers", () => {
  it("verifies the seeded demo password hash and enforces policy", async () => {
    const db = buildSeed();
    const c = db.credentials.find((x) => x.userId === "u1")!;
    expect(safeEqual(await pbkdf2(DEMO_PASSWORD, c.salt, c.iterations), c.hash)).toBe(true);
    expect(safeEqual(await pbkdf2("wrong", c.salt, c.iterations), c.hash)).toBe(false);
    expect(passwordProblems("short", 8).length).toBeGreaterThan(0);
    expect(passwordProblems("Str0ng!Pass", 8)).toEqual([]);
  });
  it("builds a valid calendar invite", () => {
    const ics = buildIcs({ uid: "m1", title: "Menu tasting, final", date: "2026-12-24", start: "16:00", end: "17:30", location: "Kitchen" });
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("SUMMARY:Menu tasting\\, final");
  });
});
