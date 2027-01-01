import type { Request, RequestHandler, Response } from "express";
import { z } from "zod";
import type { Config } from "../config/config.js";
import type { Database } from "../database/database.js";
import type { AccessService } from "../modules/access/access.service.js";
import { audit } from "../shared/audit.js";
import type { RequestMeta, TenantCtx, UserCtx } from "../shared/context.js";
import { AppError } from "../shared/errors.js";
import { MODULES } from "../shared/modules.js";
import { Paged } from "../shared/query.js";
import { sha256 } from "../shared/tokens.js";
import type { AnyRoute } from "./route.js";

export const metaOf = (req: Request, res: Response): RequestMeta =>
  ({ ip: req.ip?.replace(/^::ffff:/, "") ?? null, userAgent: req.get("user-agent")?.slice(0, 300) ?? null, correlationId: String(res.locals.correlationId) });

function parse(schema: z.ZodType | undefined, value: unknown): unknown {
  if (!schema) return undefined;
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  throw new AppError("VALIDATION_FAILED", "Check the highlighted fields.", r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
}
const tenantHeader = z.uuid().optional();

/** Runs every request through the same steps, in the order given in docs/SYSTEM_ARCHITECTURE.md, section 4. */
export function pipeline(spec: AnyRoute, deps: { config: Config; db: Database; access: AccessService }): RequestHandler {
  const { config, db, access } = deps;

  async function contextFor(req: Request, meta: RequestMeta): Promise<RequestMeta | UserCtx | TenantCtx> {
    if (spec.access === "public") {
      if (spec.cookie && (!config.appOrigins.includes(req.get("origin") ?? "") || req.get("x-requested-with") !== "evently")) {
        throw new AppError("FORBIDDEN", "This request didn't come from the Evently app.");
      }
      return meta;
    }
    const user = await access.verifyToken(req.get("authorization"), meta);
    if (spec.access === "signed-in") return access.signedIn(user);
    if (spec.access === "platform") return access.platform(user);
    const header = tenantHeader.safeParse(req.get("x-tenant-id"));
    if (!header.success) throw new AppError("BAD_REQUEST", "X-Tenant-Id is not valid.");
    return access.tenant(user, header.data, req.method !== "GET");
  }

  return async (req, res, next) => {
    let ctx: RequestMeta | UserCtx | TenantCtx | undefined;
    try {
      ctx = await contextFor(req, metaOf(req, res));
      if ("userId" in ctx) res.locals.userId = ctx.userId;
      if ("tenantId" in ctx) {
        res.locals.tenantId = ctx.tenantId;
        // Permission first: someone without it learns nothing about modules, headers or fields.
        if (typeof spec.access === "object" && !ctx.permissions.has(spec.access.permission)) throw new AppError("FORBIDDEN", "You don't have permission to do this.");
        if (spec.module && !ctx.modules.has(spec.module)) throw new AppError("MODULE_DISABLED", `${MODULES[spec.module].name} is turned off for your company.`);
      }
      let version = 0;
      if (spec.versioned) {
        const match = /^"?(\d{1,9})"?$/.exec(req.get("if-match") ?? "");
        if (!match) throw new AppError("VERSION_REQUIRED", "Send the version you last read in the If-Match header.");
        version = Number(match[1]);
      }
      const input = { params: parse(spec.params, req.params), query: parse(spec.query, req.query), body: parse(spec.body, req.body) };
      if (spec.idempotent) {
        const key = req.get("idempotency-key");
        if (!key || key.length < 8 || key.length > 200) throw new AppError("IDEMPOTENCY_KEY_REQUIRED", "This action needs an Idempotency-Key header of 8 to 200 characters.");
        const tenant = ctx as TenantCtx;
        tenant.idempotency = { key, hash: sha256(JSON.stringify([tenant.userId, spec.method, req.path, input])) };
      }
      const result = await spec.handler({ ctx, ...input, version, req, res } as never);
      if (spec.idempotent && !(ctx as TenantCtx).idempotency?.used) throw new Error(`${spec.method} ${spec.path} is marked idempotent, but its service never called once()`);
      const { data, meta } = result instanceof Paged ? (result as Paged<unknown>) : { data: result, meta: undefined };
      // Dates become text first; then anything the response schema doesn't declare is dropped.
      const body: unknown = spec.response.parse(JSON.parse(JSON.stringify(data ?? null)));
      res.status(spec.status ?? 200).json({ data: body, ...(meta ? { meta } : {}), correlationId: res.locals.correlationId as string });
    } catch (error) {
      if (ctx && "tenantId" in ctx && error instanceof AppError) await recordRefusal(ctx, req, error).catch(() => undefined);
      next(error);
    }
  };

  /** Written on its own: the refused action's transaction was rolled back. */
  async function recordRefusal(ctx: TenantCtx, req: Request, error: AppError): Promise<void> {
    const id = typeof req.params.id === "string" ? req.params.id : null;
    const action = error.code === "FORBIDDEN" || error.code === "SELF_APPROVAL" ? "access.denied" : error.code === "NOT_FOUND" && id ? "access.not_found" : null;
    if (!action) return;
    await db.transaction(ctx, (tx) => audit(tx, ctx, { action, entityType: spec.path.split("/")[1] ?? "route", entityId: id, after: { method: spec.method, path: spec.path } }));
  }
}
