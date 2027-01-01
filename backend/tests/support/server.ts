import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { LocalIdentity, LOCAL_ISSUER } from "../../scripts/lib/local-identity.js";
import { freshDatabase } from "./database.js";
import { buildApp, type Services } from "../../src/app.js";
import { createServices } from "../../src/services.js";
import type { Config } from "../../src/config/config.js";
import { Database } from "../../src/database/database.js";
import type { AnyRoute } from "../../src/http/route.js";
import { MemoryStorage } from "../../scripts/lib/memory-storage.js";
import { createLogger } from "../../src/shared/logger.js";
import { invitationToken } from "../../src/shared/tokens.js";
import { createHandlers } from "../../src/jobs/handlers.js";
import { OutboxWorker } from "../../src/jobs/outbox-worker.js";

export const ORIGIN = "http://app.test";
export const PASSWORD = "correct horse battery";
export interface Reply<T = Record<string, unknown>> {
  status: number; headers: Headers; cookie: string | null; data: T;
  meta?: { page?: number; pageSize?: number; total?: number; totalPages?: number; nextCursor?: string | null };
  error?: { code: string; message: string; details?: { path?: string; message: string }[] }; correlationId: string;
}
interface CallOptions { token?: string | undefined; tenant?: string; body?: unknown; version?: number; key?: string; headers?: Record<string, string> }
export interface Person { userId: string; email: string; token: string; membershipId: string }
export interface Company { id: string; slug: string; roles: Record<string, string>; owner: Person }

/** A running API on a real port and a real database, with a stand-in for Supabase Auth, Storage and email. */
export async function startServer(options: { rateLimits?: boolean; extraRoutes?: (s: Services) => AnyRoute[] } = {}) {
  const urls = await freshDatabase();
  const db = new Database(urls.api, 10), platformDb = new Database(urls.platform, 4), ownerDb = new Database(urls.owner, 2), workerDb = new Database(urls.worker, 2);
  const identity = await LocalIdentity.create(), storage = new MemoryStorage(), mail: { to: string; subject: string; text: string }[] = [];
  const config: Config = {
    appEnv: "local", port: 0, logLevel: "silent", appOrigins: [ORIGIN], publicAppUrl: ORIGIN, cookieDomain: undefined, trustProxy: 0,
    rateLimitEnabled: options.rateLimits ?? false, tokenPepper: "test-pepper-test-pepper-test-pepper", jwtIssuer: LOCAL_ISSUER, jwtAudience: "authenticated",
  };
  const services = createServices({ config, db, platformDb, identity, storage, keys: identity.keys, logger: createLogger("silent") });
  const app = buildApp(services, options.extraRoutes?.(services) ?? []);
  const server = app.express.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const outbox = new OutboxWorker(workerDb, createHandlers({ config, db: workerDb, storage, email: { send: (m) => { mail.push(m); return Promise.resolve(); } } }));

  async function call<T = Record<string, unknown>>(method: string, path: string, o: CallOptions = {}): Promise<Reply<T>> {
    const res = await fetch(base + (path.startsWith("/health") ? path : `/api/v1${path}`), {
      method,
      headers: {
        ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...(o.tenant ? { "x-tenant-id": o.tenant } : {}),
        ...(o.body === undefined ? {} : { "content-type": "application/json" }), ...(o.version === undefined ? {} : { "if-match": String(o.version) }),
        ...(o.key ? { "idempotency-key": o.key } : {}), ...o.headers,
      },
      ...(o.body === undefined ? {} : { body: typeof o.body === "string" ? o.body : JSON.stringify(o.body) }),
    });
    const text = await res.text();
    return { ...(text ? (JSON.parse(text) as object) : {}), status: res.status, headers: res.headers, cookie: res.headers.get("set-cookie") } as Reply<T>;
  }

  const planId = randomUUID();
  await ownerDb.transaction({}, (tx) => tx.insertInto("plans").values({ id: planId, code: `plan-${planId}`, name: "Everything", modules: ["rental", "hrms", "payroll", "logistics", "vehicles"] }).execute());

  /** Accepts an open invitation the way a person does, then signs in. */
  async function join(tenantId: string, email: string): Promise<Person> {
    const invitation = await ownerDb.transaction({}, (tx) => tx.selectFrom("invitations").select("id").where("tenant_id", "=", tenantId).where("email", "=", email).where("accepted_at", "is", null).where("revoked_at", "is", null).executeTakeFirstOrThrow());
    const accepted = await call("POST", "/auth/invitations/accept", { body: { token: invitationToken(config.tokenPepper, invitation.id), password: PASSWORD } });
    if (accepted.status !== 200) throw new Error(JSON.stringify(accepted));
    return person(tenantId, email);
  }
  async function person(tenantId: string, email: string): Promise<Person> {
    const login = await call<{ accessToken: string }>("POST", "/auth/login", { body: { email, password: PASSWORD } });
    if (login.status !== 200) throw new Error(JSON.stringify(login));
    const userId = identity.accounts.get(email)!.id;
    const m = await ownerDb.transaction({}, (tx) => tx.selectFrom("memberships").select("id").where("tenant_id", "=", tenantId).where("user_id", "=", userId).executeTakeFirstOrThrow());
    return { userId, email, token: login.data.accessToken, membershipId: m.id };
  }
  /** A company created through the real platform service, with its owner signed in. */
  async function company(o: { maxUsers?: number } = {}): Promise<Company> {
    let plan = planId;
    if (o.maxUsers) {
      plan = randomUUID();
      await ownerDb.transaction({}, (tx) => tx.insertInto("plans").values({ id: plan, code: `plan-${plan}`, name: "Small", max_users: o.maxUsers! }).execute());
    }
    const slug = `c-${randomUUID().slice(0, 12)}`, email = `owner@${slug}.test`;
    const { id } = await services.platform.createTenant({ userId: null, ip: null, correlationId: "test" }, { name: `Company ${slug}`, slug, planId: plan, trialDays: null, modules: [], owner: { email, fullName: "Olive Owner" } });
    const roles = await ownerDb.transaction({}, (tx) => tx.selectFrom("roles").select(["id", "key"]).where("tenant_id", "=", id).execute());
    return { id, slug, roles: Object.fromEntries(roles.map((r) => [r.key ?? "", r.id])), owner: await join(id, email) };
  }
  /** Someone with one of the default roles, invited by the owner. */
  async function hire(c: Company, roleKey: string, name = roleKey): Promise<Person> {
    const email = `${name}-${randomUUID().slice(0, 6)}@${c.slug}.test`.replaceAll("_", "-");
    const r = await call("POST", "/staff/invitations", { token: c.owner.token, body: { email, fullName: `Test ${name}`, roleId: c.roles[roleKey] } });
    if (r.status !== 201) throw new Error(JSON.stringify(r));
    return join(c.id, email);
  }
  const auditOf = (tenantId: string, action?: string) => ownerDb.transaction({}, (tx) => {
    let q = tx.selectFrom("audit_logs").selectAll().where("tenant_id", "=", tenantId);
    if (action) q = q.where("action", "=", action);
    return q.orderBy("seq").execute();
  });
  /** Runs everything waiting in the outbox. */
  async function drain() { while ((await outbox.runOnce()) > 0); }
  async function stop() {
    await new Promise((r) => server.close(r));
    await Promise.all([db, platformDb, ownerDb, workerDb].map((d) => d.close()));
  }
  return { call, company, hire, join, person, auditOf, stop, identity, storage, mail, drain, ownerDb, config, services, routes: app.routes };
}
export type TestServer = Awaited<ReturnType<typeof startServer>>;
