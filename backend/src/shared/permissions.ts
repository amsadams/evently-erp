/** Every permission that exists, as resource → actions. Roles can only hold codes from this list. */
const CATALOGUE = {
  settings: ["view", "manage_settings"], modules: ["manage_settings"], subscription: ["view", "manage_settings"],
  staff: ["view", "create", "edit"], roles: ["view", "create", "edit", "delete"], audit_logs: ["view", "export"],
  integrations: ["manage_settings"], backups: ["view", "create", "export"], masters: ["view", "create", "edit", "delete", "export"],
  customers: ["view", "create", "edit", "export"], leads: ["view", "create", "edit", "export"], meetings: ["view", "create", "edit"],
  events: ["view", "create", "edit", "cancel", "approve", "export"], tasks: ["view", "create", "edit"],
  quotations: ["view", "create", "edit", "approve", "print", "export"], sales_orders: ["view", "create", "edit"],
  invoices: ["view", "create", "edit", "approve", "cancel", "print", "export"], receipts: ["view", "create", "edit", "cancel"], refunds: ["create", "approve"],
  payment_links: ["view", "create", "cancel"],
  vendors: ["view", "create", "edit", "view_financial", "export"], requisitions: ["view", "create", "approve"],
  purchase_orders: ["view", "create", "edit", "approve", "cancel", "print"], purchase_invoices: ["view", "create", "edit", "approve", "cancel"], vendor_payments: ["view", "create"],
  items: ["view", "create", "edit", "export"], stock: ["view", "create", "edit", "approve", "export"],
  rental: ["view", "create", "edit", "approve", "manage_settings"],
  dispatch: ["view", "create", "edit", "approve", "print"], trips: ["view", "create", "edit", "approve"], vehicles: ["view", "edit"],
  accounting: ["view", "create", "edit", "approve", "manage_settings", "export"], expenses: ["view", "create", "edit", "approve", "reject"],
  petty_cash: ["view", "create", "approve"], tax: ["view", "edit", "approve", "manage_settings"], einvoice: ["create", "cancel"], eway_bills: ["view", "create", "edit", "cancel"],
  production: ["view", "create", "edit", "approve", "view_financial"],
  attendance: ["view", "edit"], leave: ["approve"], payroll: ["view", "create", "edit", "approve"], incentives: ["view", "create", "approve"],
  messages: ["view", "create"], reports: ["view", "export"],
} as const satisfies Record<string, readonly string[]>;

type Catalogue = typeof CATALOGUE;
type Resource = keyof Catalogue;
/** `view_financial` is separate on purpose: people can open an event without seeing its margin. */
export type Permission = { [R in Resource]: `${R}.${Catalogue[R][number]}` }[Resource] | "view_financial";

const of = (r: Resource) => CATALOGUE[r].map((a) => `${r}.${a}` as Permission);
export const ALL_PERMISSIONS: Permission[] = [...(Object.keys(CATALOGUE) as Resource[]).flatMap(of), "view_financial"];
const known = new Set<string>(ALL_PERMISSIONS);
export const isPermission = (code: string): code is Permission => known.has(code);

/** All actions of each named resource. */
export const all = (...resources: Resource[]): Permission[] => resources.flatMap(of);
export const view = (...resources: Resource[]): Permission[] => resources.map((r) => `${r}.view`).filter(isPermission);

/** The 19 codes today's screens check, and what each one needs now. Remove once every screen uses the new codes. */
export const LEGACY_CODES: Record<string, Permission[]> = {
  "events.read": ["events.view"], "events.write": ["events.create", "events.edit", "events.cancel"],
  "clients.read": ["customers.view", "leads.view"], "clients.write": ["customers.create", "customers.edit", "leads.create", "leads.edit"],
  "vendors.read": ["vendors.view", "purchase_orders.view"], "vendors.write": ["vendors.create", "vendors.edit", "purchase_orders.create", "purchase_orders.edit"],
  "quotes.read": ["quotations.view"], "quotes.write": ["quotations.create", "quotations.edit"], "quotes.approve": ["quotations.approve"],
  "finance.read": ["invoices.view", "accounting.view", "view_financial"], "finance.write": ["invoices.create", "receipts.create", "expenses.create"],
  "tasks.write": ["tasks.create", "tasks.edit"], "inventory.write": ["stock.create", "stock.edit"], "reports.read": ["reports.view"],
  "settings.manage": ["settings.manage_settings"], "audit.read": ["audit_logs.view"], "staff.manage": ["staff.create", "staff.edit"],
  "attendance.manage": ["attendance.edit"], "incentives.manage": ["incentives.approve"],
};
export const legacyCodes = (held: ReadonlySet<string>): string[] =>
  Object.entries(LEGACY_CODES).filter(([, needs]) => needs.every((p) => held.has(p))).map(([code]) => code);
