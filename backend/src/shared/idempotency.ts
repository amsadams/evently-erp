import { sql } from "kysely";
import { json, type Tx } from "../database/database.js";
import type { Ctx } from "./context.js";
import { AppError } from "./errors.js";

/**
 * Runs the work once per key and returns the saved answer to any repeat. The key commits with the
 * work, so a request that failed can be tried again. A simultaneous repeat waits for the first.
 */
export async function once<T>(tx: Tx, ctx: Ctx, work: () => Promise<T>): Promise<T> {
  const key = ctx.idempotency;
  if (!key) throw new AppError("IDEMPOTENCY_KEY_REQUIRED", "This action needs an Idempotency-Key header.");
  key.used = true;
  const mine = () => tx.selectFrom("idempotency_keys").where("tenant_id", "=", ctx.tenantId).where("key", "=", key.key);
  await tx.deleteFrom("idempotency_keys").where("tenant_id", "=", ctx.tenantId).where("key", "=", key.key)
    .where("created_at", "<", sql<Date>`now() - interval '24 hours'`).execute();
  const first = await tx.insertInto("idempotency_keys").values({ tenant_id: ctx.tenantId, key: key.key, request_hash: key.hash })
    .onConflict((c) => c.columns(["tenant_id", "key"]).doNothing()).returning("key").executeTakeFirst();
  if (!first) {
    const saved = await mine().select(["request_hash", "response"]).executeTakeFirstOrThrow();
    if (saved.request_hash !== key.hash) throw new AppError("IDEMPOTENCY_MISMATCH", "This Idempotency-Key was already used for a different request.");
    return saved.response as T;
  }
  const result = await work();
  await tx.updateTable("idempotency_keys").set({ status: 200, response: json(result ?? null) })
    .where("tenant_id", "=", ctx.tenantId).where("key", "=", key.key).execute();
  return result;
}
