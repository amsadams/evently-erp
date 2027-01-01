/** The optional modules. What is always on (core, CRM, sales, purchasing, inventory, accounting base) is not listed. */
export const MODULES = {
  rental: { name: "Rental", needs: [] }, production: { name: "Production", needs: [] },
  hrms: { name: "HRMS", needs: [] }, payroll: { name: "Payroll", needs: ["hrms"] }, incentives: { name: "Incentives", needs: ["hrms"] },
  logistics: { name: "Logistics", needs: [] }, vehicles: { name: "Vehicles and drivers", needs: ["logistics"] }, eway_bills: { name: "E-way bills", needs: ["logistics"] },
  petty_cash: { name: "Petty cash", needs: [] }, advanced_accounting: { name: "Advanced accounting", needs: [] },
  payment_gateway: { name: "Payment gateway", needs: [] }, whatsapp: { name: "WhatsApp", needs: [] },
  einvoicing: { name: "E-invoicing", needs: [] }, advanced_reporting: { name: "Advanced reporting", needs: [] },
} as const satisfies Record<string, { name: string; needs: readonly string[] }>;

export type ModuleKey = keyof typeof MODULES;
export const MODULE_KEYS = Object.keys(MODULES) as ModuleKey[];
export const isModule = (key: string): key is ModuleKey => Object.hasOwn(MODULES, key);
const needs = (key: ModuleKey): readonly ModuleKey[] => MODULES[key].needs;
export const missingDependencies = (key: ModuleKey, enabled: ReadonlySet<string>): ModuleKey[] => needs(key).filter((n) => !enabled.has(n));
export const neededBy = (key: ModuleKey, enabled: ReadonlySet<string>): ModuleKey[] => MODULE_KEYS.filter((m) => enabled.has(m) && needs(m).includes(key));
