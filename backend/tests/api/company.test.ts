import { randomUUID } from "node:crypto";
import { z } from "zod";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { route } from "../../src/http/route.js";
import { audit } from "../../src/shared/audit.js";
import { once } from "../../src/shared/idempotency.js";
import { buildOpenApi } from "../../src/http/openapi.js";
import { PASSWORD, startServer, type Company, type TestServer } from "../support/server.js";

let s: TestServer, c: Company;
beforeAll(async () => {
  s = await startServer({ extraRoutes: ({ db }) => [
    // Nothing in this phase creates money over HTTP yet, so this proves the pipeline later modules will use.
    route({ method: "POST", path: "/test/receipts", summary: "Test", access: { permission: "receipts.create" }, idempotent: true, body: z.strictObject({ amountPaise: z.int() }), response: z.object({ id: z.string() }), status: 201,
      handler: ({ ctx, body }) => db.transaction(ctx, (tx) => once(tx, ctx, async () => { await audit(tx, ctx, { action: "test.receipt", entityType: "receipt", after: body }); return { id: randomUUID() }; })) }),
    route({ method: "GET", path: "/test/rental", summary: "Test", access: { permission: "rental.view" }, module: "rental", response: z.object({ ok: z.boolean() }), handler: () => Promise.resolve({ ok: true }) }),
    route({ method: "GET", path: "/test/crash", summary: "Test", access: "member", response: z.object({}), handler: () => Promise.reject(new Error("relation erp.secrets does not exist")) }),
    route({ method: "GET", path: "/test/leak", summary: "Test", access: "member", response: z.object({ name: z.string() }), handler: () => Promise.resolve({ name: "Vendor", bankAccount: "1234" }) }),
  ] });
  c = await s.company();
});
afterAll(() => s.stop());
const as = (token = c.owner.token) => ({ token });

describe("profile and preferences", () => {
  it("describes the person, their company and the codes today's screens use", async () => {
    const r = await s.call<{ current: { permissions: string[]; legacyPermissions: string[]; role: { key: string } } }>("GET", "/me", as());
    expect(r.data).toMatchObject({ email: c.owner.email, companies: [{ id: c.id }], current: { role: { key: "owner" }, modules: [] } });
    expect(r.data.current.legacyPermissions).toHaveLength(19);
    const driver = await s.hire(c, "driver");
    expect((await s.call<{ current: { permissions: string[] } }>("GET", "/me", as(driver.token))).data.current.permissions).toEqual([]);
  });
  it("keeps preferences per person", async () => {
    const other = await s.hire(c, "driver");
    expect((await s.call("PUT", "/me/preferences", { ...as(), body: { theme: "dark", dashboard: ["events"] } })).status).toBe(200);
    expect((await s.call("GET", "/me/preferences", as())).data).toEqual({ theme: "dark", dashboard: ["events"] });
    expect((await s.call("GET", "/me/preferences", as(other.token))).data).toEqual({});
  });
});

describe("company details and settings", () => {
  it("saves with the version you read, refuses an older one, and audits before and after", async () => {
    const now = await s.call<{ version: number; name: string }>("GET", "/tenant/profile", as());
    const save = (version?: number) => s.call<{ version: number }>("PATCH", "/tenant/profile", { ...as(), ...(version ? { version } : {}), body: { name: "New Name", stateCode: "27" } });
    expect((await save()).error?.code).toBe("VERSION_REQUIRED");
    expect((await save(now.data.version)).data).toMatchObject({ name: "New Name", stateCode: "27", version: now.data.version + 1 });
    expect((await save(now.data.version)).error?.code).toBe("VERSION_CONFLICT");
    expect((await s.auditOf(c.id, "company.updated")).at(-1)).toMatchObject({ before: { name: now.data.name }, after: { name: "New Name" }, user_id: c.owner.userId });
  });
  it("starts from defaults, and rejects unknown settings and groups", async () => {
    expect((await s.call("GET", "/tenant/settings/workflow", as())).data).toEqual({ value: { allowSelfApproval: false }, version: 0 });
    expect((await s.call("PUT", "/tenant/settings/workflow", { ...as(), version: 0, body: { allowSelfApproval: true } })).data).toEqual({ value: { allowSelfApproval: true }, version: 1 });
    expect((await s.call("PUT", "/tenant/settings/workflow", { ...as(), version: 0, body: { allowSelfApproval: false } })).error?.code).toBe("VERSION_CONFLICT");
    expect((await s.call("PUT", "/tenant/settings/workflow", { ...as(), version: 1, body: { allowSelfApproval: true, isAdmin: true } })).status).toBe(422);
    expect((await s.call("GET", "/tenant/settings/nothing", as())).status).toBe(422);
  });
  it("shows the plan and what is used", async () => {
    expect((await s.call("GET", "/tenant/subscription", as())).data).toMatchObject({ status: "active", plan: { name: "Everything" } });
    expect((await s.call<{ users: number }>("GET", "/tenant/usage", as())).data.users).toBeGreaterThan(0);
  });
});

describe("modules", () => {
  const set = (key: string, on: boolean) => s.call("POST", `/tenant/modules/${key}/${on ? "enable" : "disable"}`, { ...as(), body: { reason: "Testing" } });
  it("keeps to the plan and to what each module needs", async () => {
    expect((await set("whatsapp", true)).error?.code).toBe("PLAN_LIMIT_REACHED");
    expect(await set("payroll", true)).toMatchObject({ status: 409, error: { code: "DEPENDENCY_MISSING", details: [{ path: "hrms" }] } });
    expect((await set("hrms", true)).status).toBe(200);
    expect((await set("payroll", true)).status).toBe(200);
    expect(await set("hrms", false)).toMatchObject({ status: 409, error: { code: "IN_USE", details: [{ path: "payroll" }] } });
    expect((await set("payroll", false)).status).toBe(200);
    expect((await set("hrms", false)).status).toBe(200);
  });
  it("never ends with a module on and the one it needs off", async () => {
    for (let i = 0; i < 10; i++) {
      await set("vehicles", false);
      await set("logistics", true);
      await Promise.all([set("vehicles", true), set("logistics", false)]);
      const list = (await s.call<{ key: string; enabled: boolean }[]>("GET", "/tenant/modules", as())).data;
      const on = (k: string) => list.find((m) => m.key === k)!.enabled;
      expect(on("vehicles") && !on("logistics")).toBe(false);
    }
  });
  it("blocks a module's routes while it is off", async () => {
    expect((await s.call("GET", "/test/rental", as())).error?.code).toBe("MODULE_DISABLED");
    await set("rental", true);
    expect((await s.call("GET", "/test/rental", as())).status).toBe(200);
  });
});

describe("roles", () => {
  it("creates, edits and deletes a custom role, but not one in use or built in", async () => {
    const made = await s.call<{ id: string; version: number }>("POST", "/roles", { ...as(), body: { name: "Decorator", rank: 20, permissions: ["events.view"] } });
    expect(made.status).toBe(201);
    expect((await s.call("POST", "/roles", { ...as(), body: { name: "decorator", rank: 20, permissions: [] } })).error?.code).toBe("DUPLICATE");
    expect((await s.call("PUT", `/roles/${made.data.id}/permissions`, { ...as(), version: 1, body: { permissions: ["events.view", "made.up"] } })).status).toBe(422);
    expect((await s.call("PUT", `/roles/${made.data.id}/permissions`, { ...as(), version: 1, body: { permissions: ["tasks.view"] } })).data).toMatchObject({ permissions: ["tasks.view"], version: 2 });
    const p = await s.hire({ ...c, roles: { ...c.roles, decorator: made.data.id } }, "decorator");
    expect((await s.call("DELETE", `/roles/${made.data.id}`, as())).error?.code).toBe("IN_USE");
    expect((await s.call("DELETE", `/roles/${c.roles.driver}`, as())).error?.code).toBe("IN_USE");
    const member = await s.call<{ version: number }>("GET", `/staff/${p.membershipId}`, as());
    await s.call("PATCH", `/staff/${p.membershipId}`, { ...as(), version: member.data.version, body: { roleId: c.roles.driver } });
    expect((await s.call("DELETE", `/roles/${made.data.id}`, as())).status).toBe(200);
  });
});

describe("staff list", () => {
  it("searches, sorts and pages, and refuses anything undocumented", async () => {
    await s.hire(c, "store_manager", "zelda");
    const r = await s.call<{ fullName: string }[]>("GET", "/staff?search=zelda&sort=-fullName&pageSize=5", as());
    expect(r.data).toMatchObject([{ fullName: "Test zelda" }]);
    expect(r.meta).toEqual({ page: 1, pageSize: 5, total: 1, totalPages: 1 });
    expect((await s.call<unknown[]>("GET", "/staff?search=%25", as())).data).toEqual([]); // a wildcard is just a character
    for (const q of ["sort=passwordHash", "pageSize=101", "nonsense=1"]) expect([q, (await s.call("GET", `/staff?${q}`, as())).status]).toEqual([q, 422]);
  });
});

describe("audit log", () => {
  it("pages by cursor without repeats, newest first", async () => {
    const seen: string[] = [];
    let cursor: string | null | undefined = undefined;
    do {
      const r: Awaited<ReturnType<typeof s.call<{ id: string }[]>>> = await s.call<{ id: string }[]>("GET", `/audit-logs?pageSize=7${cursor ? `&cursor=${cursor}` : ""}`, as());
      seen.push(...r.data.map((x) => x.id));
      cursor = r.meta?.nextCursor;
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBe((await s.auditOf(c.id)).length);
  });
});

describe("files", () => {
  const begin = (over = {}) => s.call<{ id: string; upload: { url: string } }>("POST", "/files", { ...as(), body: { ownerType: "company", ownerId: c.id, name: "bill.pdf", contentType: "application/pdf", sizeBytes: 9, ...over } });
  async function upload(bytes: Buffer, over = {}) {
    const f = await begin({ sizeBytes: bytes.length, ...over });
    s.storage.objects.set(f.data.upload.url.replace("memory://upload/", ""), bytes);
    expect((await s.call("POST", `/files/${f.data.id}/complete`, as())).status).toBe(200);
    await s.drain();
    return s.call<{ url: string }>("GET", `/files/${f.data.id}/url`, as());
  }
  it("serves a file only after checking what it really is", async () => {
    expect((await upload(Buffer.from("%PDF-1.7\n"))).data.url).toContain(`tenant/${c.id}/`);
    expect((await upload(Buffer.from("<html><script>steal()</script></html>"))).status).toBe(409);
    expect((await upload(Buffer.from("%PDF-1.7\n"), { sizeBytes: 500 })).status).toBe(409);
  });
  it("refuses other types, large files, mismatched names and other owners", async () => {
    for (const over of [{ contentType: "image/svg+xml", name: "x.svg" }, { sizeBytes: 11 * 1024 * 1024 }, { name: "bill.exe" }, { name: "../../bill.pdf" }]) expect((await begin(over)).status).toBe(422);
    expect((await begin({ ownerId: randomUUID() })).status).toBe(404);
    const driver = await s.hire(c, "driver");
    expect((await s.call("POST", "/files", { ...as(driver.token), body: { ownerType: "company", ownerId: c.id, name: "a.pdf", contentType: "application/pdf", sizeBytes: 9 } })).status).toBe(403);
  });
});

describe("the request pipeline", () => {
  it("runs a repeated request once", async () => {
    const key = randomUUID(), send = (amountPaise = 500) => s.call<{ id: string }>("POST", "/test/receipts", { ...as(), key, body: { amountPaise } });
    expect((await s.call("POST", "/test/receipts", { ...as(), body: { amountPaise: 1 } })).error?.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
    const replies = await Promise.all([send(), send(), send()]);
    expect(new Set(replies.map((r) => r.data.id)).size).toBe(1);
    expect(await s.auditOf(c.id, "test.receipt")).toHaveLength(1);
    expect((await send(900)).error?.code).toBe("IDEMPOTENCY_MISMATCH");
  });
  it("never shows internal errors, and gives a reference instead", async () => {
    const r = await s.call("GET", "/test/crash", { ...as(), headers: { "x-correlation-id": "my-reference-1" } });
    expect(r).toMatchObject({ status: 500, error: { code: "INTERNAL" }, correlationId: "my-reference-1" });
    expect(JSON.stringify(r.error)).not.toMatch(/erp|relation/);
    expect((await s.call("GET", "/test/crash", { ...as(), headers: { "x-correlation-id": "<script>" } })).correlationId).toMatch(/^[0-9a-f-]{36}$/);
  });
  it("leaves out fields the response doesn't declare", async () => expect((await s.call("GET", "/test/leak", as())).data).toEqual({ name: "Vendor" }));
  it("rejects unknown fields, bad JSON, bad IDs, unknown paths and large bodies", async () => {
    expect((await s.call("POST", "/roles", { ...as(), body: { name: "A", rank: 1, permissions: [], tenantId: randomUUID() } })).status).toBe(422);
    expect((await s.call("POST", "/roles", { ...as(), body: "{oops", headers: { "content-type": "application/json" } })).status).toBe(400);
    expect((await s.call("GET", "/staff/not-an-id", as())).status).toBe(422);
    expect((await s.call("GET", "/nothing", as())).status).toBe(404);
    expect((await s.call("POST", "/auth/login", { body: { email: "a@b.test", password: "x".repeat(1_100_000) } })).status).toBe(413);
  });
  it("sends security headers, and CORS only to our own app", async () => {
    const ours = await s.call("GET", "/health/live", { headers: { origin: "http://app.test" } }), theirs = await s.call("GET", "/health/live", { headers: { origin: "http://evil.test" } });
    expect(ours.headers.get("access-control-allow-origin")).toBe("http://app.test");
    expect(theirs.headers.get("access-control-allow-origin")).toBeNull();
    expect(ours.headers.get("strict-transport-security")).toBeTruthy();
    expect(ours.headers.get("x-powered-by")).toBeNull();
    expect((await s.call("GET", "/health/ready")).status).toBe(200);
  });
  it("describes every route in the OpenAPI document", () => {
    const doc = buildOpenApi(s.routes) as { paths: Record<string, Record<string, unknown>> };
    for (const r of s.routes) expect(doc.paths[r.path.replace(/:(\w+)/g, "{$1}")]).toHaveProperty(r.method.toLowerCase());
  });
});

describe("platform administration", () => {
  it("needs a listed administrator with a second factor, and sets up a whole company", async () => {
    const email = `root-${randomUUID().slice(0, 8)}@platform.test`;
    await s.identity.createUser({ email, password: PASSWORD });
    const account = s.identity.accounts.get(email)!;
    const token = async () => (await s.call<{ accessToken: string }>("POST", "/auth/login", { body: { email, password: PASSWORD } })).data.accessToken;
    await s.ownerDb.transaction({}, (tx) => tx.insertInto("platform_admins").values({ user_id: account.id }).execute());
    expect((await s.call("GET", "/platform/tenants", { token: await token() })).error?.code).toBe("SECOND_FACTOR_REQUIRED");
    account.secondFactor = true;
    const t = { token: await token() };

    const plan = await s.call<{ id: string }>("POST", "/platform/plans", { ...t, body: { code: `p-${randomUUID().slice(0, 8)}`, name: "Starter", maxUsers: 5, maxStorageBytes: null, modules: ["hrms", "payroll"] } });
    expect(plan.status).toBe(201);
    const input = { name: "Brand New", slug: `new-${randomUUID().slice(0, 8)}`, planId: plan.data.id, trialDays: 14, modules: ["payroll"], owner: { email: "boss@new.test", fullName: "Boss" } };
    expect((await s.call("POST", "/platform/tenants", { ...t, body: input })).error?.code).toBe("DEPENDENCY_MISSING");
    const made = await s.call<{ id: string }>("POST", "/platform/tenants", { ...t, body: { ...input, modules: ["hrms", "payroll"] } });
    expect(made.status).toBe(201);
    expect((await s.call("POST", "/platform/tenants", { ...t, body: { ...input, modules: [] } })).error?.code).toBe("DUPLICATE");
    const boss = await s.join(made.data.id, "boss@new.test");
    expect((await s.call<{ current: { modules: string[] } }>("GET", "/me", { token: boss.token })).data.current.modules.sort()).toEqual(["hrms", "payroll"]);

    expect((await s.call("POST", `/platform/tenants/${made.data.id}/suspend`, { ...t, body: { reason: "Unpaid" } })).status).toBe(200);
    expect((await s.call("GET", "/staff", { token: boss.token })).error?.code).toBe("SUBSCRIPTION_INACTIVE");
    expect((await s.call("POST", `/platform/tenants/${made.data.id}/reactivate`, { ...t, body: { reason: "Paid" } })).status).toBe(200);
    expect((await s.call("GET", "/staff", { token: boss.token })).status).toBe(200);
    expect((await s.auditOf(made.data.id)).map((x) => x.action)).toEqual(expect.arrayContaining(["company.created", "company.suspended", "company.reactivated"]));
    expect((await s.call("GET", "/staff", { ...t, tenant: made.data.id })).status).toBe(403); // no business data by default
  });
});
