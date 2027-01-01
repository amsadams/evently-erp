import { json, type Tx } from "../../database/database.js";
import { DEFAULT_ACCOUNTS } from "../../shared/chart-of-accounts.js";
import { redact } from "../../shared/redact.js";
import { SYSTEM_ROLES } from "../../shared/roles.js";

export const plans = (tx: Tx) => tx.selectFrom("plans").select(["id", "code", "name", "max_users", "max_storage_bytes", "modules", "is_active"]).orderBy("name").execute();
export const plan = (tx: Tx, id: string) => tx.selectFrom("plans").select(["id", "modules"]).where("id", "=", id).where("is_active", "=", true).executeTakeFirst();
export const insertPlan = (tx: Tx, v: { code: string; name: string; max_users: number | null; max_storage_bytes: number | null; modules: string[] }) => tx.insertInto("plans").values(v).returning("id").executeTakeFirstOrThrow();

export const tenants = (tx: Tx, limit: number, offset: number) => tx.selectFrom("tenants as t").innerJoin("subscriptions as s", "s.tenant_id", "t.id").innerJoin("plans as p", "p.id", "s.plan_id")
  .select(["t.id", "t.slug", "t.name", "t.status", "t.created_at", "s.status as subscription", "s.trial_ends_on", "p.name as plan"]).orderBy("t.created_at", "desc").orderBy("t.id").limit(limit).offset(offset).execute();
export const countTenants = async (tx: Tx) => Number((await tx.selectFrom("tenants").select(({ fn }) => fn.countAll<number>().as("n")).executeTakeFirstOrThrow()).n);
export const setStatus = (tx: Tx, id: string, from: string, to: string, by: string) => tx.updateTable("tenants").set({ status: to, updated_by: by }).where("id", "=", id).where("status", "=", from).returning("id").executeTakeFirst();
export const tenantExists = async (tx: Tx, id: string) => (await tx.selectFrom("tenants").select("id").where("id", "=", id).executeTakeFirst()) !== undefined;
export const setSubscription = (tx: Tx, tenantId: string, set: { plan_id: string; status: string; trial_ends_on: string | null; current_period_end: string | null }) =>
  tx.updateTable("subscriptions").set(set).where("tenant_id", "=", tenantId).returning("id").executeTakeFirst();

/** Everything a new company needs before its owner first signs in. */
export async function createTenant(tx: Tx, v: { id: string; name: string; slug: string; by: string | null; planId: string; trialEndsOn: string | null; modules: string[] }): Promise<{ ownerRoleId: string }> {
  await tx.insertInto("tenants").values({ id: v.id, name: v.name, slug: v.slug, created_by: v.by }).execute();
  await tx.insertInto("subscriptions").values({ tenant_id: v.id, plan_id: v.planId, status: v.trialEndsOn ? "trial" : "active", trial_ends_on: v.trialEndsOn }).execute();
  const roles = await tx.insertInto("roles").values(SYSTEM_ROLES.map((r) => ({ tenant_id: v.id, key: r.key, name: r.name, description: r.description, rank: r.rank, is_system: true }))).returning(["id", "key"]).execute();
  const idOf = new Map(roles.map((r) => [r.key, r.id]));
  await tx.insertInto("role_permissions").values(SYSTEM_ROLES.flatMap((r) => r.permissions.map((permission) => ({ tenant_id: v.id, role_id: idOf.get(r.key)!, permission })))).execute();
  if (v.modules.length > 0) await tx.insertInto("tenant_modules").values(v.modules.map((module_key) => ({ tenant_id: v.id, module_key, enabled: true, changed_by: v.by, reason: "Company created" }))).execute();
  const accounts = await tx.insertInto("accounts").values(DEFAULT_ACCOUNTS.map((a) => ({ tenant_id: v.id, code: a.code, name: a.name, type: a.type }))).returning(["id", "code"]).execute();
  const accountOf = new Map(accounts.map((a) => [a.code, a.id]));
  await tx.insertInto("ledger_mappings").values(DEFAULT_ACCOUNTS.flatMap((a) => (a.mapping ? [{ tenant_id: v.id, key: a.mapping, account_id: accountOf.get(a.code)! }] : []))).execute();
  return { ownerRoleId: idOf.get("owner")! };
}
export const invite = (tx: Tx, v: { id: string; tenant_id: string; email: string; full_name: string; role_id: string; token_hash: string; expires_at: Date }) => tx.insertInto("invitations").values(v).execute();

export const log = (tx: Tx, v: { user_id: string | null; ip: string | null; correlation_id: string | null; action: string; subject_id: string; details: object }) =>
  tx.insertInto("platform_audit_logs").values({ ...v, details: json(redact(v.details)) }).execute();
