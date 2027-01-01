import { ALL_PERMISSIONS, all, view, type Permission } from "./permissions.js";

export interface SystemRole { key: string; name: string; description: string; rank: number; permissions: Permission[] }
export const OWNER = "owner";

const except = (remove: (p: Permission) => boolean) => ALL_PERMISSIONS.filter((p) => !remove(p));
const role = (key: string, name: string, rank: number, description: string, permissions: Permission[]): SystemRole =>
  ({ key, name, rank, description, permissions: [...new Set(permissions)] });

/**
 * Copied into each new company, which may then adjust them. Rank decides who may manage whom:
 * only someone with a higher rank can change a person or a role.
 */
export const SYSTEM_ROLES: SystemRole[] = [
  role(OWNER, "Tenant Owner", 100, "Everything, including the subscription. At least one must remain.", ALL_PERMISSIONS),
  role("admin", "Tenant Admin", 90, "Everything except the subscription and ownership.", except((p) => p.startsWith("subscription."))),
  role("general_manager", "General Manager", 80, "All operations, approvals and financial view.",
    except((p) => /^(subscription|modules|integrations|backups)\./.test(p) || p.endsWith(".manage_settings") || ["roles.create", "roles.edit", "roles.delete"].includes(p))),
  role("accounts_manager", "Accounts Manager", 60, "Billing, purchase invoices, accounting and tax.",
    [...all("invoices", "receipts", "refunds", "payment_links", "purchase_invoices", "vendor_payments", "accounting", "expenses", "petty_cash", "tax", "einvoice", "eway_bills", "reports"),
      ...view("customers", "events", "quotations", "sales_orders", "vendors", "purchase_orders", "items", "stock", "masters"), "vendors.view_financial", "view_financial"]),
  role("inventory_manager", "Inventory Manager", 60, "Items, stock and adjustments with approval.",
    [...all("items", "stock", "rental", "dispatch"), ...view("events", "vendors", "purchase_orders", "requisitions", "masters", "reports"), "requisitions.create", "trips.view", "vehicles.view"]),
  role("purchase_manager", "Purchase Manager", 60, "Vendors, requisitions, orders and receipts.",
    [...all("vendors", "requisitions", "purchase_orders"), ...view("events", "items", "stock", "purchase_invoices", "masters", "reports"), "stock.create", "purchase_invoices.create"]),
  role("sales_manager", "Sales Manager", 60, "Leads, customers and quotations, including approval.",
    [...all("customers", "leads", "meetings", "quotations", "sales_orders", "tasks"), ...view("events", "invoices", "receipts", "items", "stock", "masters", "reports", "messages"), "events.create", "events.edit", "messages.create"]),
  role("event_manager", "Event Manager", 60, "Assigned events, tasks, crew and reservations.",
    [...all("tasks", "meetings"), ...view("events", "customers", "quotations", "vendors", "items", "stock", "dispatch", "masters"), "events.edit", "stock.create", "requisitions.view", "requisitions.create"]),
  role("store_manager", "Store Manager", 50, "One or more warehouses: receive, issue, return and count.",
    [...view("items", "stock", "dispatch", "events", "masters", "purchase_orders"), "stock.create", "stock.edit", "dispatch.create", "dispatch.edit", "dispatch.print"]),
  role("store_executive", "Store Executive", 30, "The same warehouses, without adjustments or approvals.",
    [...view("items", "stock", "dispatch", "events"), "stock.create", "dispatch.create"]),
  role("billing_executive", "Billing Executive", 30, "Draft and issue invoices, and record receipts.",
    [...view("customers", "events", "quotations", "sales_orders", "invoices", "receipts"), "invoices.create", "invoices.edit", "invoices.approve", "invoices.print", "receipts.create"]),
  role("driver", "Driver", 10, "Own trips only.", []),
  role("hr_manager", "HR Manager", 60, "Employees, attendance and payroll.",
    [...all("attendance", "leave", "payroll"), "incentives.view", "staff.view", "masters.view", "reports.view"]),
  role("hr_executive", "HR Executive", 30, "Employees and attendance.", [...all("attendance"), "staff.view", "masters.view"]),
  role("production_manager", "Production Manager", 60, "Production orders and their costs.",
    [...all("production"), ...view("items", "stock", "events", "masters", "requisitions"), "requisitions.create", "stock.create"]),
  role("production_executive", "Production Executive", 30, "Production orders without costs.",
    ["production.view", "production.create", "production.edit", ...view("items", "stock")]),
];
