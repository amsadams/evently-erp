import { json, type Tx } from "../database/database.js";
import type { Ctx } from "./context.js";
import { redact } from "./redact.js";

export interface AuditEntry { action: string; entityType: string; entityId?: string | null; before?: unknown; after?: unknown; reason?: string | null }

/** Written in the same transaction as the change, so a saved change always has its entry. */
export async function audit(tx: Tx, ctx: Ctx, entry: AuditEntry): Promise<void> {
  await tx.insertInto("audit_logs").values({
    tenant_id: ctx.tenantId, user_id: ctx.userId, action: entry.action, entity_type: entry.entityType, entity_id: entry.entityId ?? null,
    before: entry.before === undefined ? null : json(redact(entry.before)),
    after: entry.after === undefined ? null : json(redact(entry.after)),
    reason: entry.reason ?? null, ip: ctx.ip, correlation_id: ctx.correlationId,
  }).execute();
}
