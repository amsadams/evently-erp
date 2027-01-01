import { describe, expect, it } from "vitest";
import { financialYear } from "@/lib/calculations/periods";

describe("Indian financial year", () => {
  const at = (iso: string, back?: number) => { const { from, to } = financialYear(new Date(`${iso}T12:00:00`), back); return `${from} ${to}`; };
  it("runs April to March, so January belongs to the year that began last April", () => {
    expect(at("2027-01-02")).toBe("2026-04-01 2027-03-31");
    expect(at("2027-03-31")).toBe("2026-04-01 2027-03-31");
    expect(at("2027-04-01")).toBe("2027-04-01 2028-03-31");
    expect(at("2026-12-31")).toBe("2026-04-01 2027-03-31");
  });
  it("steps back to the previous year", () => {
    expect(at("2027-01-02", 1)).toBe("2025-04-01 2026-03-31");
  });
});
