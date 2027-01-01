import { json, type Tx } from "../database/database.js";
import type { Ctx } from "./context.js";

/** Records something to do after commit. Anything outside the database (email, PDF, provider) goes through here. */
export async function raise(tx: Tx, ctx: Ctx, type: string, payload: Record<string, unknown>): Promise<void> {
  await tx.insertInto("outbox_events").values({ tenant_id: ctx.tenantId, type, payload: json(payload), correlation_id: ctx.correlationId }).execute();
}
