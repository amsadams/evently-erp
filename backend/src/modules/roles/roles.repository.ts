import { sql } from "kysely";
import type { Tx } from "../../database/database.js";

const select = (tx: Tx, tenantId: string) => tx.selectFrom("roles as r").where("r.tenant_id", "=", tenantId).select((eb) => [
  "r.id", "r.key", "r.name", "r.description", "r.rank", "r.is_system", "r.version",
  sql<string[]>`coalesce((select array_agg(p.permission order by p.permission) from erp.role_permissions p where p.tenant_id = r.tenant_id and p.role_id = r.id), '{}')`.as("permissions"),
  eb.selectFrom("memberships as m").select(({ fn }) => fn.countAll<number>().as("n")).whereRef("m.tenant_id", "=", "r.tenant_id").whereRef("m.role_id", "=", "r.id").as("members"),
]);
export const list = (tx: Tx, tenantId: string) => select(tx, tenantId).orderBy("r.rank", "desc").orderBy("r.name").execute();
export const get = (tx: Tx, tenantId: string, id: string) => select(tx, tenantId).where("r.id", "=", id).executeTakeFirst();
/** Waits for anyone changing the same role, so a grant is always checked against what the role holds now. */
export const lock = (tx: Tx, tenantId: string, id: string) => tx.selectFrom("roles").select("id").where("tenant_id", "=", tenantId).where("id", "=", id).forNoKeyUpdate().executeTakeFirst();
export const insert = (tx: Tx, v: { tenant_id: string; name: string; description: string; rank: number; created_by: string }) => tx.insertInto("roles").values(v).returning("id").executeTakeFirstOrThrow();
export const update = (tx: Tx, tenantId: string, id: string, version: number, set: { name?: string; description?: string; updated_by: string }) =>
  tx.updateTable("roles").set(set).where("tenant_id", "=", tenantId).where("id", "=", id).where("version", "=", version).returning("id").executeTakeFirst();
export async function setPermissions(tx: Tx, tenantId: string, roleId: string, permissions: string[]) {
  await tx.deleteFrom("role_permissions").where("tenant_id", "=", tenantId).where("role_id", "=", roleId).execute();
  if (permissions.length > 0) await tx.insertInto("role_permissions").values(permissions.map((permission) => ({ tenant_id: tenantId, role_id: roleId, permission }))).execute();
}
export const openInvitations = async (tx: Tx, tenantId: string, roleId: string) =>
  (await tx.selectFrom("invitations").select("id").where("tenant_id", "=", tenantId).where("role_id", "=", roleId).where("accepted_at", "is", null).where("revoked_at", "is", null).executeTakeFirst()) !== undefined;
export const remove = (tx: Tx, tenantId: string, id: string) => tx.deleteFrom("roles").where("tenant_id", "=", tenantId).where("id", "=", id).execute();
