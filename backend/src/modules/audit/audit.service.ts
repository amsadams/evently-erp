import type { Database } from "../../database/database.js";
import type { TenantCtx } from "../../shared/context.js";
import { invalid } from "../../shared/errors.js";
import { Paged } from "../../shared/query.js";
import * as repo from "./audit.repository.js";

export type AuditService = ReturnType<typeof createAuditService>;

export function createAuditService({ db }: { db: Database }) {
  return {
    /** Pages by position instead of page number, so new entries don't shift the list while someone reads it. */
    list: (ctx: TenantCtx, q: Omit<repo.AuditQuery, "before"> & { cursor?: string | undefined }) => db.transaction(ctx, async (tx) => {
      const before = q.cursor ? Number(Buffer.from(q.cursor, "base64url").toString()) : null;
      if (before !== null && !(Number.isSafeInteger(before) && before > 0)) throw invalid("cursor", "This cursor is not valid.");
      const rows = await repo.list(tx, ctx.tenantId, { ...q, before });
      const page = rows.slice(0, q.pageSize), last = page.at(-1);
      return new Paged(page.map((r) => ({
        id: r.id, at: r.at.toISOString(), user: r.user_id ? { id: r.user_id, name: r.full_name } : null, action: r.action, entityType: r.entity_type, entityId: r.entity_id,
        before: r.before, after: r.after, reason: r.reason, ip: r.ip, correlationId: r.correlation_id,
      })), { pageSize: q.pageSize, nextCursor: rows.length > q.pageSize && last ? Buffer.from(String(last.seq)).toString("base64url") : null });
    }),
  };
}
