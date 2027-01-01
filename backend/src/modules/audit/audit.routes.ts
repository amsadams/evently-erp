import { z } from "zod";
import { route } from "../../http/route.js";
import type { AuditService } from "./audit.service.js";

const query = z.strictObject({
  cursor: z.string().max(40).optional(), pageSize: z.coerce.number().int().min(1).max(100).default(25),
  "filter[entityType]": z.string().max(60).optional(), "filter[entityId]": z.string().max(100).optional(), "filter[userId]": z.uuid().optional(), "filter[action]": z.string().max(60).optional(),
});
const entry = z.object({
  id: z.uuid(), at: z.iso.datetime(), user: z.object({ id: z.uuid(), name: z.string().nullable() }).nullable(), action: z.string(), entityType: z.string(), entityId: z.string().nullable(),
  before: z.unknown(), after: z.unknown(), reason: z.string().nullable(), ip: z.string().nullable(), correlationId: z.string().nullable(),
});

export function auditRoutes({ audit }: { audit: AuditService }) {
  return [
    route({ method: "GET", path: "/audit-logs", summary: "Who did what, newest first", access: { permission: "audit_logs.view" }, query, response: z.array(entry),
      handler: ({ ctx, query: q }) => audit.list(ctx, { cursor: q.cursor, pageSize: q.pageSize, entityType: q["filter[entityType]"], entityId: q["filter[entityId]"], userId: q["filter[userId]"], action: q["filter[action]"] }) }),
  ];
}
