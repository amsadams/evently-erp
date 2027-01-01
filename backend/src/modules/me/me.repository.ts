import { json, type Tx } from "../../database/database.js";

export const profile = (tx: Tx, userId: string) => tx.selectFrom("profiles").select(["email", "full_name", "phone"]).where("id", "=", userId).executeTakeFirst();
export const companies = (tx: Tx, userId: string) =>
  tx.selectFrom("memberships as m").innerJoin("tenants as t", "t.id", "m.tenant_id").select(["t.id", "t.name", "t.slug"])
    .where("m.user_id", "=", userId).where("m.status", "=", "active").orderBy("t.name").execute();
export const preferences = async (tx: Tx, tenantId: string, userId: string) =>
  (await tx.selectFrom("user_preferences").select("value").where("tenant_id", "=", tenantId).where("user_id", "=", userId).executeTakeFirst())?.value;
export const savePreferences = (tx: Tx, tenantId: string, userId: string, value: object) =>
  tx.insertInto("user_preferences").values({ tenant_id: tenantId, user_id: userId, value: json(value) })
    .onConflict((c) => c.columns(["tenant_id", "user_id"]).doUpdateSet({ value: json(value), updated_at: new Date() })).execute();
export const sessions = (tx: Tx, userId: string) =>
  tx.selectFrom("user_sessions").select(["id", "created_at", "last_seen_at", "ip", "user_agent"]).where("user_id", "=", userId).where("revoked_at", "is", null).orderBy("last_seen_at", "desc").limit(50).execute();
export const endSession = (tx: Tx, userId: string, id: string) =>
  tx.updateTable("user_sessions").set({ revoked_at: new Date() }).where("user_id", "=", userId).where("id", "=", id).where("revoked_at", "is", null).returning("id").executeTakeFirst();
