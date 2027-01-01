import { describe, expect, it } from "vitest";
import { allocate, multiply, percentOf, splitTax, sumPaise } from "../../src/shared/money.js";
import { financialYearOf } from "../../src/shared/financial-year.js";
import { ALL_PERMISSIONS, LEGACY_CODES, legacyCodes } from "../../src/shared/permissions.js";
import { SYSTEM_ROLES } from "../../src/shared/roles.js";
import { MODULES, missingDependencies, neededBy } from "../../src/shared/modules.js";
import { sniffType } from "../../src/shared/file-types.js";
import { redact } from "../../src/shared/redact.js";

describe("money", () => {
  it("multiplies by a decimal quantity and rounds half up, without floats", () => {
    expect(multiply(123_450, "2")).toBe(246_900);
    expect(multiply(333, "0.5")).toBe(167);
    expect(multiply(-333, "0.5")).toBe(-167);
    expect(multiply(100, "1.005")).toBe(101); // 1.005 * 100 is 100.49999999999999 in floating point
  });
  it("takes a percentage", () => expect(percentOf(900_000, "18")).toBe(162_000));
  it("matches the worked examples in the business rules", () => {
    expect(splitTax(900_000, "18", "exclusive")).toEqual({ taxable: 900_000, tax: 162_000, total: 1_062_000 });
    expect(splitTax(900_000, "18", "inclusive")).toEqual({ taxable: 762_712, tax: 137_288, total: 900_000 });
  });
  it("splits an amount without losing a paisa", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(sumPaise(allocate(999_999_999_999_999, [3, 7, 11]))).toBe(999_999_999_999_999);
    expect(allocate(50, [0, 0])).toEqual([0, 0]);
  });
  it("refuses amounts that aren't whole paise", () => {
    expect(() => multiply(10.5, "1")).toThrow();
    expect(() => sumPaise([Number.MAX_SAFE_INTEGER, 1])).toThrow();
    expect(() => multiply(100, "1e3")).toThrow();
  });
});

it("runs the financial year from April to March", () => {
  expect(financialYearOf("2027-03-31")).toBe("2026-27");
  expect(financialYearOf("2027-04-01")).toBe("2027-28");
  expect(financialYearOf("2099-12-01")).toBe("2099-00");
});

describe("permissions and roles", () => {
  it("only gives roles permissions that exist", () => {
    for (const role of SYSTEM_ROLES) for (const p of role.permissions) expect(ALL_PERMISSIONS).toContain(p);
  });
  it("gives the owner everything, and only the owner the subscription", () => {
    expect(SYSTEM_ROLES.find((r) => r.key === "owner")!.permissions).toEqual(ALL_PERMISSIONS);
    expect(SYSTEM_ROLES.filter((r) => r.permissions.some((p) => p.startsWith("subscription.manage"))).map((r) => r.key)).toEqual(["owner"]);
  });
  it("keeps money away from store, driver and production staff", () => {
    for (const key of ["store_manager", "store_executive", "driver", "production_executive", "event_manager"])
      expect(SYSTEM_ROLES.find((r) => r.key === key)!.permissions).not.toContain("view_financial");
  });
  it("still answers with the 19 codes the screens use", () => {
    expect(Object.keys(LEGACY_CODES)).toHaveLength(19);
    expect(legacyCodes(new Set(ALL_PERMISSIONS))).toHaveLength(19);
    expect(legacyCodes(new Set(["events.view", "invoices.view"]))).toEqual(["events.read"]);
  });
});

it("knows which modules need each other", () => {
  expect(Object.keys(MODULES)).toHaveLength(14);
  expect(missingDependencies("payroll", new Set())).toEqual(["hrms"]);
  expect(neededBy("logistics", new Set(["vehicles", "rental", "eway_bills"]))).toEqual(["vehicles", "eway_bills"]);
});

it("recognises files by their content, not their name", () => {
  expect(sniffType(Buffer.from("%PDF-1.7\n"))).toBe("application/pdf");
  expect(sniffType(Buffer.from("<html><script>alert(1)</script>"))).toBeNull();
  expect(sniffType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
  expect(sniffType(Buffer.from("name,amount\nA,10\n"))).toBe("text/csv");
});

it("hides secrets at any depth", () => {
  expect(redact({ name: "A", password: "x", nested: [{ accessToken: "y", accountNumber: "1234567890", pan: "ABCDE1234F" }] }))
    .toEqual({ name: "A", password: "[hidden]", nested: [{ accessToken: "[hidden]", accountNumber: "••••7890", pan: "••••234F" }] });
});
