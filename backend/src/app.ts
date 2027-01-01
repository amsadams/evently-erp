import { randomUUID } from "node:crypto";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type ErrorRequestHandler, type Express, type Request } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { buildOpenApi } from "./http/openapi.js";
import { pipeline } from "./http/pipeline.js";
import type { AnyRoute } from "./http/route.js";
import { auditRoutes } from "./modules/audit/audit.routes.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { companyRoutes } from "./modules/company/company.routes.js";
import { fileRoutes } from "./modules/files/files.routes.js";
import { meRoutes } from "./modules/me/me.routes.js";
import { platformRoutes } from "./modules/platform/platform.routes.js";
import { roleRoutes } from "./modules/roles/roles.routes.js";
import { staffRoutes } from "./modules/staff/staff.routes.js";
import type { Services } from "./services.js";
import { AppError, notFound } from "./shared/errors.js";
import { sha256 } from "./shared/tokens.js";

export type { Services };

export const allRoutes = (s: Services): AnyRoute[] =>
  [authRoutes(s), meRoutes(s), companyRoutes(s), staffRoutes(s), roleRoutes(s), auditRoutes(s), fileRoutes(s), platformRoutes(s)].flat();

export function buildApp(s: Services, extraRoutes: AnyRoute[] = []): { express: Express; routes: AnyRoute[] } {
  const { config, logger } = s, app = express(), routes = allRoutes(s), served = [...routes, ...extraRoutes];
  app.set("trust proxy", config.trustProxy);
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    const given = req.get("x-correlation-id"), started = performance.now();
    res.locals.correlationId = given && /^[\w-]{8,64}$/.test(given) ? given : randomUUID();
    res.setHeader("X-Correlation-Id", res.locals.correlationId as string);
    res.once("finish", () => logger.info({
      correlationId: res.locals.correlationId as string, tenantId: res.locals.tenantId as string | undefined, userId: res.locals.userId as string | undefined,
      method: req.method, route: res.locals.route as string | undefined, status: res.statusCode, ms: Math.round(performance.now() - started),
    }, "request"));
    next();
  });
  app.use(helmet());
  app.use(cors({
    origin: config.appOrigins, credentials: true, maxAge: 600, methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Authorization", "Content-Type", "If-Match", "Idempotency-Key", "X-Tenant-Id", "X-Requested-With", "X-Correlation-Id"],
    exposedHeaders: ["X-Correlation-Id", "Retry-After"],
  }));
  app.get("/health/live", (_req, res) => { res.json({ status: "up" }); });
  app.get("/health/ready", (_req, res, next) => { s.db.ping().then(() => res.json({ status: "up" })).catch(() => next(new AppError("UNAVAILABLE", "Not ready."))); });

  // Counted in this process. With several API instances each one counts separately, until a shared store is added.
  const limit = (perMinute: number, key: (req: Request) => string) => rateLimit({
    windowMs: 60_000, limit: perMinute, standardHeaders: "draft-8", legacyHeaders: false, keyGenerator: key, skip: () => !config.rateLimitEnabled,
    handler: (_req, _res, next) => next(new AppError("RATE_LIMITED", "Too many requests. Wait a minute and try again.", undefined, 60)),
  });
  const address = (req: Request) => ipKeyGenerator(req.ip ?? "");
  const api = express.Router();
  api.use(limit(1000, address), limit(300, (req) => { const t = req.get("authorization"); return t ? sha256(t) : address(req); }));
  api.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  api.use(express.json({ limit: "1mb" }), cookieParser());
  for (const r of served) {
    const method = r.method.toLowerCase() as "get" | "post" | "put" | "patch" | "delete";
    api[method](r.path, (_req, res, next) => { res.locals.route = `${r.method} ${r.path}`; next(); }, ...(r.guarded ? [limit(10, address)] : []), pipeline(r, s));
  }
  if (config.appEnv !== "production") {
    const document = buildOpenApi(routes);
    api.get("/openapi.json", (_req, res) => { res.json(document); });
  }
  app.use("/api/v1", api);
  app.use((_req, _res, next) => next(notFound("Page")));

  const onError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (res.headersSent) return next(error);
    const e = toAppError(error), correlationId = res.locals.correlationId as string;
    if (e.status >= 500) logger.error({ err: error, correlationId }, "request failed");
    if (e.retryAfterSeconds) res.setHeader("Retry-After", String(e.retryAfterSeconds));
    res.status(e.status).json({ error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) }, correlationId });
  };
  app.use(onError);
  return { express: app, routes };
}

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  switch ((error as { type?: string } | null)?.type) { // raised by express.json
    case "entity.too.large": return new AppError("TOO_LARGE", "This request is too large.");
    case "entity.parse.failed": return new AppError("BAD_REQUEST", "The request body is not valid JSON.");
    case "encoding.unsupported": case "charset.unsupported": return new AppError("UNSUPPORTED_TYPE", "This content type is not supported.");
    default: return new AppError("INTERNAL", "Something went wrong. If it happens again, share the reference below.");
  }
}
