import type { Tx } from "../../database/database.js";

export interface AuditQuery { before: number | null; pageSize: number; entityType?: string | undefined; entityId?: string | undefined; userId?: string | undefined; action?: string | undefined }
export function list(tx: Tx, tenantId: string, q: AuditQuery) {
  let s = tx.selectFrom("audit_logs as a").leftJoin("profiles as p", "p.id", "a.user_id")
    .select(["a.id", "a.seq", "a.at", "a.user_id", "p.full_name", "a.action", "a.entity_type", "a.entity_id", "a.before", "a.after", "a.reason", "a.ip", "a.correlation_id"]).where("a.tenant_id", "=", tenantId);
  if (q.before !== null) s = s.where("a.seq", "<", q.before);
  if (q.entityType) s = s.where("a.entity_type", "=", q.entityType);
  if (q.entityId) s = s.where("a.entity_id", "=", q.entityId);
  if (q.userId) s = s.where("a.user_id", "=", q.userId);
  if (q.action) s = s.where("a.action", "=", q.action);
  return s.orderBy("a.seq", "desc").limit(q.pageSize + 1).execute();
}
