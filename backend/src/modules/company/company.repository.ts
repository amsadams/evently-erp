import { sql } from "kysely";
import { json, type Tx } from "../../database/database.js";

const PROFILE = ["id", "slug", "name", "legal_name", "email", "phone", "address", "state_code", "version"] as const;
export const profile = (tx: Tx, id: string) => tx.selectFrom("tenants").select(PROFILE).where("id", "=", id).executeTakeFirstOrThrow();
export const updateProfile = (tx: Tx, id: string, version: number, set: Record<string, string | null>) =>
  tx.updateTable("tenants").set(set).where("id", "=", id).where("version", "=", version).returning(PROFILE).executeTakeFirst();

/** Makes changes that depend on a count or on other rows (seats, modules, storage) happen one at a time. */
export const lock = (tx: Tx, id: string) => tx.selectFrom("tenants").select("id").where("id", "=", id).forNoKeyUpdate().executeTakeFirstOrThrow();

export const subscription = (tx: Tx, tenantId: string) =>
  tx.selectFrom("subscriptions as s").innerJoin("plans as p", "p.id", "s.plan_id")
    .select(["s.status", "s.trial_ends_on", "s.current_period_end", "p.code", "p.name", "p.max_users", "p.max_storage_bytes", "p.modules"])
    .where("s.tenant_id", "=", tenantId).executeTakeFirstOrThrow();

const count = async (q: { executeTakeFirstOrThrow(): Promise<{ n: number }> }) => Number((await q.executeTakeFirstOrThrow()).n);
export const activeUsers = (tx: Tx, tenantId: string) =>
  count(tx.selectFrom("memberships").select(({ fn }) => fn.countAll<number>().as("n")).where("tenant_id", "=", tenantId).where("status", "=", "active"));
export const openInvitations = (tx: Tx, tenantId: string) =>
  count(tx.selectFrom("invitations").select(({ fn }) => fn.countAll<number>().as("n")).where("tenant_id", "=", tenantId)
    .where("accepted_at", "is", null).where("revoked_at", "is", null).where("expires_at", ">", sql<Date>`now()`));
export const storageBytes = (tx: Tx, tenantId: string) =>
  count(tx.selectFrom("files").select(sql<number>`coalesce(sum(size_bytes), 0)::bigint`.as("n")).where("tenant_id", "=", tenantId).where("status", "!=", "rejected"));

export const enabledModules = async (tx: Tx, tenantId: string) =>
  new Set((await tx.selectFrom("tenant_modules").select("module_key").where("tenant_id", "=", tenantId).where("enabled", "=", true).execute()).map((m) => m.module_key));
export const setModule = (tx: Tx, tenantId: string, key: string, enabled: boolean, by: string, reason: string) => {
  const set = { enabled, changed_by: by, reason, changed_at: new Date() };
  return tx.insertInto("tenant_modules").values({ tenant_id: tenantId, module_key: key, ...set }).onConflict((c) => c.columns(["tenant_id", "module_key"]).doUpdateSet(set)).execute();
};

export const setting = (tx: Tx, tenantId: string, group: string) =>
  tx.selectFrom("tenant_settings").select(["value", "version"]).where("tenant_id", "=", tenantId).where("group_key", "=", group).executeTakeFirst();
/** Version 0 means "never saved". Returns nothing when someone else saved first. */
export const saveSetting = (tx: Tx, tenantId: string, group: string, version: number, value: object, by: string) =>
  version === 0
    ? tx.insertInto("tenant_settings").values({ tenant_id: tenantId, group_key: group, value: json(value), updated_by: by })
        .onConflict((c) => c.columns(["tenant_id", "group_key"]).doNothing()).returning("version").executeTakeFirst()
    : tx.updateTable("tenant_settings").set({ value: json(value), updated_by: by }).where("tenant_id", "=", tenantId).where("group_key", "=", group).where("version", "=", version).returning("version").executeTakeFirst();
