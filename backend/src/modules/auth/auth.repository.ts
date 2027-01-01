import { sql } from "kysely";
import type { Tx } from "../../database/database.js";
import type { RequestMeta } from "../../shared/context.js";

export const LOCK_AFTER = 5, LOCK_MINUTES = 15;
const window = sql<Date>`now() - make_interval(mins => ${LOCK_MINUTES})`;

export const lockedUntil = async (tx: Tx, emailHash: string) =>
  (await tx.selectFrom("login_attempts").select("locked_until").where("email_hash", "=", emailHash).where("locked_until", ">", sql<Date>`now()`).executeTakeFirst())?.locked_until ?? null;

/** One statement, so failures that arrive together are all counted. */
export const addFailure = (tx: Tx, emailHash: string) =>
  tx.insertInto("login_attempts").values({ email_hash: emailHash, failures: 1 }).onConflict((c) => c.column("email_hash").doUpdateSet((eb) => {
    const failures = eb.case().when("login_attempts.last_failed_at", "<", window).then(1).else(eb("login_attempts.failures", "+", 1)).end();
    return {
      failures, last_failed_at: sql<Date>`now()`,
      locked_until: eb.case().when(failures, ">=", LOCK_AFTER).then(sql<Date>`now() + make_interval(mins => ${LOCK_MINUTES})`).else(null).end(),
    };
  })).execute();
export const clearFailures = (tx: Tx, emailHash: string) => tx.deleteFrom("login_attempts").where("email_hash", "=", emailHash).execute();

export const openSession = (tx: Tx, id: string, userId: string, meta: RequestMeta) =>
  tx.insertInto("user_sessions").values({ id, user_id: userId, ip: meta.ip, user_agent: meta.userAgent }).execute();
export const sessionIsOpen = async (tx: Tx, id: string) =>
  (await tx.selectFrom("user_sessions").select("id").where("id", "=", id).where("revoked_at", "is", null).executeTakeFirst()) !== undefined;
export const endSessions = (tx: Tx, userId: string, which: { only?: string; except?: string } = {}) => {
  let q = tx.updateTable("user_sessions").set({ revoked_at: new Date() }).where("user_id", "=", userId).where("revoked_at", "is", null);
  if (which.only) q = q.where("id", "=", which.only);
  if (which.except) q = q.where("id", "!=", which.except);
  return q.returning("id").execute();
};
export const companiesOf = (tx: Tx, userId: string) =>
  tx.selectFrom("memberships").select("tenant_id").where("user_id", "=", userId).where("status", "=", "active").execute().then((r) => r.map((m) => m.tenant_id));
export const emailOf = async (tx: Tx, userId: string) => (await tx.selectFrom("profiles").select("email").where("id", "=", userId).executeTakeFirst())?.email;

export const openInvitation = (tx: Tx, tokenHash: string) =>
  tx.selectFrom("invitations").select(["id", "tenant_id", "email", "full_name", "role_id"]).where("token_hash", "=", tokenHash)
    .where("accepted_at", "is", null).where("revoked_at", "is", null).where("expires_at", ">", sql<Date>`now()`).executeTakeFirst();
/** False when someone else used or withdrew it a moment ago. */
export const useInvitation = async (tx: Tx, id: string) =>
  (await tx.updateTable("invitations").set({ accepted_at: new Date() }).where("id", "=", id).where("accepted_at", "is", null).where("revoked_at", "is", null).returning("id").executeTakeFirst()) !== undefined;
export const ensureProfile = (tx: Tx, p: { id: string; email: string; full_name: string }) =>
  tx.insertInto("profiles").values(p).onConflict((c) => c.column("id").doNothing()).execute();
/** A person who left and is invited again gets their old membership back, with the new role. */
export const join = async (tx: Tx, m: { tenant_id: string; user_id: string; role_id: string }) =>
  (await tx.insertInto("memberships").values({ ...m, created_by: m.user_id }).onConflict((c) => c.columns(["tenant_id", "user_id"])
    .doUpdateSet({ role_id: m.role_id, status: "active", updated_by: m.user_id }).where("memberships.status", "=", "inactive")).returning("id").executeTakeFirst())?.id;
