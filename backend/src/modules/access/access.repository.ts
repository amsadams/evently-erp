import { sql } from "kysely";
import type { Tx } from "../../database/database.js";

export const session = (tx: Tx, id: string, userId: string) =>
  tx.selectFrom("user_sessions").select(["id", "last_seen_at"]).where("id", "=", id).where("user_id", "=", userId).where("revoked_at", "is", null).executeTakeFirst();
export const seen = (tx: Tx, id: string) => tx.updateTable("user_sessions").set({ last_seen_at: new Date() }).where("id", "=", id).execute();

export const memberships = (tx: Tx, userId: string) =>
  tx.selectFrom("memberships").select(["id", "tenant_id", "role_id"]).where("user_id", "=", userId).where("status", "=", "active").execute();

/** Call only with a company the person was just found to belong to. */
export const enterTenant = (tx: Tx, tenantId: string) => sql`select set_config('app.tenant_id', ${tenantId}, true)`.execute(tx);

export async function company(tx: Tx, tenantId: string, roleId: string) {
  const [tenant, role, permissions, modules] = [
    await tx.selectFrom("tenants as t").innerJoin("subscriptions as s", "s.tenant_id", "t.id").innerJoin("plans as p", "p.id", "s.plan_id")
      .select(["t.status", "s.status as subscription", "s.trial_ends_on", "p.modules"]).where("t.id", "=", tenantId).executeTakeFirst(),
    await tx.selectFrom("roles").select(["id", "key", "rank"]).where("tenant_id", "=", tenantId).where("id", "=", roleId).executeTakeFirstOrThrow(),
    await tx.selectFrom("role_permissions").select("permission").where("tenant_id", "=", tenantId).where("role_id", "=", roleId).execute(),
    await tx.selectFrom("tenant_modules").select("module_key").where("tenant_id", "=", tenantId).where("enabled", "=", true).execute(),
  ];
  return { tenant, role, permissions: permissions.map((p) => p.permission), modules: modules.map((m) => m.module_key) };
}
export const isPlatformAdmin = async (tx: Tx, userId: string) =>
  (await tx.selectFrom("platform_admins").select("user_id").where("user_id", "=", userId).executeTakeFirst()) !== undefined;
