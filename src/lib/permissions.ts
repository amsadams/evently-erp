import type { PermissionCode, Role } from "@/types";

export function can(role: Role | undefined, code: PermissionCode): boolean {
  return !!role?.permissions.includes(code);
}

/** Permission needed for each quick-create dialog. */
export const CREATE_PERMISSIONS: Record<string, PermissionCode> = {
  event: "events.write", lead: "clients.write", client: "clients.write", meeting: "clients.write", task: "tasks.write", quotation: "quotes.write", expense: "finance.write",
  vendor: "vendors.write", inventory: "inventory.write", department: "settings.manage",
};

/** Route → permission required to see it (UI visibility only; real authorization belongs on the server). */
export const ROUTE_PERMISSIONS: Record<string, PermissionCode | undefined> = {
  "/dashboard": undefined,
  "/clients": "clients.read",
  "/leads": "clients.read",
  "/events": "events.read",
  "/vendors": "vendors.read",
  "/departments": "events.read",
  "/quotations": "quotes.read",
  "/invoices": "finance.read",
  "/tasks": undefined,
  "/calendar": undefined,
  "/finance": "finance.read",
  "/inventory": "events.read",
  "/documents": undefined,
  "/reports": "reports.read",
  "/notifications": undefined,
  "/settings": undefined,
  "/meetings": "clients.read",
  "/attendance": undefined,
  "/incentives": undefined,
  "/masters": "events.read",
  "/registers": "reports.read",
  "/ledgers": "finance.read",
  "/feedback": "events.read",
  "/account": undefined,
  "/responses": undefined,
};
