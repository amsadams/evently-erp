import type { DB, PermissionCode, Role } from "@/types";

export function can(role: Role | undefined, code: PermissionCode): boolean {
  return !!role?.permissions.includes(code);
}

/**
 * Nobody may hand out, or act on, more access than they hold. Roles that can edit roles
 * (settings.manage) are above all others, whatever else they have switched off.
 */
export function outranks(actor: Role | undefined, target: Role | undefined): boolean {
  if (!actor || !target) return false;
  return can(actor, "settings.manage") || target.permissions.every((p) => can(actor, p));
}

/**
 * Why the signed-in user may not change this staff account, or null when they may.
 * `userId` is undefined for a new account; `roleId` is the role being given, if any.
 */
export function staffChangeBlocked(db: Pick<DB, "users" | "roles"> & { currentUserId: string }, userId?: string, roleId?: string): string | null {
  const roleFor = (id?: string) => db.roles.find((r) => r.id === db.users.find((u) => u.id === id)?.roleId);
  const actor = roleFor(db.currentUserId);
  const target = userId === undefined ? undefined : db.users.find((u) => u.id === userId);
  if (userId !== undefined && !target) return "Staff account not found.";
  if (target && !outranks(actor, roleFor(target.id))) return "This account has more access than yours. Ask an administrator.";
  if (roleId === undefined || roleId === target?.roleId) return null;
  const role = db.roles.find((r) => r.id === roleId);
  if (!role) return "Choose a valid role.";
  if (userId === db.currentUserId) return "You can't change your own role. Ask another administrator.";
  return outranks(actor, role) ? null : `You can't give the ${role.name} role, because it has more access than yours.`;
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
