import { sql } from "kysely";
import type { Tx } from "../../database/database.js";
import { contains, sortBy } from "../../shared/query.js";
import { OWNER } from "../../shared/roles.js";

const people = (tx: Tx, tenantId: string) => tx.selectFrom("memberships as m").innerJoin("profiles as p", "p.id", "m.user_id")
  .innerJoin("roles as r", (j) => j.onRef("r.tenant_id", "=", "m.tenant_id").onRef("r.id", "=", "m.role_id")).where("m.tenant_id", "=", tenantId);
const COLUMNS = ["m.id", "m.user_id", "p.email", "p.full_name", "p.phone", "m.status", "m.created_at", "m.version", "r.id as role_id", "r.key as role_key", "r.name as role_name", "r.rank as role_rank"] as const;
const SORTS = { fullName: "p.full_name", email: "p.email", createdAt: "m.created_at" } as const;

export interface StaffQuery { search?: string | undefined; sort: string; page: number; pageSize: number; status?: string | undefined; roleId?: string | undefined }
export async function list(tx: Tx, tenantId: string, q: StaffQuery) {
  let base = people(tx, tenantId);
  if (q.search) { const like = contains(q.search); base = base.where((eb) => eb.or([eb("p.full_name", "ilike", like), eb("p.email", "ilike", like)])); }
  if (q.status) base = base.where("m.status", "=", q.status);
  if (q.roleId) base = base.where("m.role_id", "=", q.roleId);
  const { field, direction } = sortBy(q.sort);
  const rows = await base.select(COLUMNS).orderBy(SORTS[field as keyof typeof SORTS], direction).orderBy("m.id").limit(q.pageSize).offset((q.page - 1) * q.pageSize).execute();
  const { n } = await base.select(({ fn }) => fn.countAll<number>().as("n")).executeTakeFirstOrThrow();
  return { rows, total: Number(n) };
}
export const get = (tx: Tx, tenantId: string, id: string) => people(tx, tenantId).select(COLUMNS).where("m.id", "=", id).executeTakeFirst();
/** Locked in ID order, so two owners removing each other wait instead of both succeeding. */
export const activeOwners = async (tx: Tx, tenantId: string) =>
  (await tx.selectFrom("memberships").select("id").where("tenant_id", "=", tenantId).where("status", "=", "active")
    .where("role_id", "in", (q) => q.selectFrom("roles").select("id").where("tenant_id", "=", tenantId).where("key", "=", OWNER)).orderBy("id").forUpdate().execute()).map((m) => m.id);
export const update = (tx: Tx, tenantId: string, id: string, set: { role_id?: string; status?: string; updated_by: string }, version?: number) => {
  let q = tx.updateTable("memberships").set(set).where("tenant_id", "=", tenantId).where("id", "=", id);
  if (version !== undefined) q = q.where("version", "=", version);
  return q.returning("id").executeTakeFirst();
};

export const invitations = (tx: Tx, tenantId: string) => tx.selectFrom("invitations as i").leftJoin("roles as r", (j) => j.onRef("r.tenant_id", "=", "i.tenant_id").onRef("r.id", "=", "i.role_id"))
  .select(["i.id", "i.email", "i.full_name", "i.expires_at", "i.created_at", "r.name as role_name", "r.rank as role_rank"]).where("i.tenant_id", "=", tenantId)
  .where("i.accepted_at", "is", null).where("i.revoked_at", "is", null).orderBy("i.created_at", "desc");
export const isMember = async (tx: Tx, tenantId: string, email: string) =>
  (await people(tx, tenantId).select("m.id").where("p.email", "=", email).where("m.status", "=", "active").executeTakeFirst()) !== undefined;
/** An expired invitation would otherwise block a new one to the same address. */
export const closeExpired = (tx: Tx, tenantId: string, email: string) => tx.updateTable("invitations").set({ revoked_at: new Date() })
  .where("tenant_id", "=", tenantId).where("email", "=", email).where("accepted_at", "is", null).where("revoked_at", "is", null).where("expires_at", "<=", sql<Date>`now()`).execute();
export const invite = (tx: Tx, v: { id: string; tenant_id: string; email: string; full_name: string; role_id: string; token_hash: string; expires_at: Date; created_by: string }) => tx.insertInto("invitations").values(v).execute();
export const revoke = (tx: Tx, tenantId: string, id: string) => tx.updateTable("invitations").set({ revoked_at: new Date() }).where("tenant_id", "=", tenantId).where("id", "=", id).execute();
