/** Who can reach what: every route, every role, every other company's record. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SYSTEM_ROLES } from "../../src/shared/roles.js";
import { PASSWORD, startServer, type Company, type Person, type TestServer } from "../support/server.js";

let s: TestServer, a: Company, b: Company;
beforeAll(async () => { s = await startServer(); [a, b] = await Promise.all([s.company(), s.company()]); });
afterAll(() => s.stop());

const fill = (path: string, id: string = randomUUID()) => path.replace(":id", id).replace(":key", "rental").replace(":group", "workflow");

describe("every route", () => {
  it("states who may use it, and the public list is exactly this", () => {
    expect(s.routes.length).toBeGreaterThan(40);
    expect(s.routes.filter((r) => r.access === "public").map((r) => `${r.method} ${r.path}`).sort()).toEqual([
      "POST /auth/invitations/accept", "POST /auth/login", "POST /auth/logout", "POST /auth/password/forgot", "POST /auth/password/reset", "POST /auth/refresh"]);
  });
  it("refuses a request without a token", async () => {
    for (const r of s.routes.filter((x) => x.access !== "public")) expect([r.path, (await s.call(r.method, fill(r.path))).status]).toEqual([r.path, 401]);
  });
  it("refuses each default role exactly when it lacks the permission", async () => {
    const guarded = s.routes.filter((r) => typeof r.access === "object");
    const people = await Promise.all(SYSTEM_ROLES.filter((r) => r.key !== "owner").map(async (role) => ({ role, person: await s.hire(a, role.key) })));
    await Promise.all(people.map(async ({ role, person }) => {
      for (const r of guarded) {
        const needs = (r.access as { permission: string }).permission;
        // Without a body, allowed writes stop at validation or a missing record, so nothing is changed.
        const res = await s.call(r.method, fill(r.path), { token: person.token });
        const refused = res.status === 403 && res.error?.code === "FORBIDDEN";
        expect([role.key, r.method, r.path, refused]).toEqual([role.key, r.method, r.path, !(role.permissions as string[]).includes(needs)]);
      }
    }));
  });
  it("refuses company staff, including owners, on platform routes", async () => {
    for (const r of s.routes.filter((x) => x.access === "platform")) expect([r.path, (await s.call(r.method, fill(r.path), { token: a.owner.token })).status]).toEqual([r.path, 403]);
  });
});

describe("another company's records", () => {
  it("answers 404 on every route that takes an ID, and records the attempt", async () => {
    const theirs = await s.hire(b, "driver");
    const invitation = await s.call<{ id: string }>("POST", "/staff/invitations", { token: b.owner.token, body: { email: "x@other.test", fullName: "Xavier", roleId: b.roles.driver } });
    const file = await s.call<{ id: string }>("POST", "/files", { token: b.owner.token, body: { ownerType: "company", ownerId: b.id, name: "a.pdf", contentType: "application/pdf", sizeBytes: 10 } });
    const ids: Record<string, string> = { staff: theirs.membershipId, roles: b.roles.driver!, invitations: invitation.data.id, files: file.data.id };
    const bodies: Record<string, unknown> = { "PATCH /staff/:id": { roleId: a.roles.driver }, "PATCH /roles/:id": { description: "x" }, "PUT /roles/:id/permissions": { permissions: [] } };
    const routes = s.routes.filter((r) => typeof r.access === "object" || r.access === "member").filter((r) => r.path.includes(":id"));
    expect(routes.length).toBeGreaterThanOrEqual(12);
    for (const r of routes) {
      const kind = r.path.includes("invitations") ? "invitations" : r.path.split("/")[1]!;
      const body = bodies[`${r.method} ${r.path}`];
      const res = await s.call(r.method, fill(r.path, ids[kind]), { token: a.owner.token, version: 1, ...(body ? { body } : {}) });
      expect([r.method, r.path, res.status]).toEqual([r.method, r.path, 404]);
    }
    expect((await s.auditOf(a.id, "access.not_found")).map((x) => x.entity_id)).toContain(theirs.membershipId);
    expect((await s.call("GET", `/staff/${theirs.membershipId}`, { token: b.owner.token })).data).toMatchObject({ status: "active", role: { key: "driver" } });
  });
  it("ignores a company header for a company you aren't in, without saying if it exists", async () => {
    const real = await s.call("GET", "/staff", { token: a.owner.token, tenant: b.id }), fake = await s.call("GET", "/staff", { token: a.owner.token, tenant: randomUUID() });
    expect(real.status).toBe(403);
    expect(real.error).toEqual(fake.error);
  });
  it("never lists them", async () => {
    await s.call("POST", "/staff/invitations", { token: a.owner.token, body: { email: "waiting@join.test", fullName: "Waiting", roleId: a.roles.driver } });
    for (const path of ["/staff", "/roles", "/staff/invitations", "/audit-logs"]) {
      const r = await s.call<unknown[]>("GET", path === "/staff" || path === "/audit-logs" ? `${path}?pageSize=100` : path, { token: a.owner.token });
      expect(r.data.length).toBeGreaterThan(0);
      expect(JSON.stringify(r.data)).not.toMatch(new RegExp(`${b.id}|${b.slug}`));
    }
  });
  it("can't be reached by naming their role", async () => {
    const r = await s.call("POST", "/staff/invitations", { token: a.owner.token, body: { email: "y@join.test", fullName: "Yusuf", roleId: b.roles.driver } });
    expect(r.status).toBe(404);
  });
});

describe("raising your own access (F15)", () => {
  let gm: Person, admin: Person, peer: Person, driver: Person;
  beforeAll(async () => { [gm, admin, peer, driver] = await Promise.all([s.hire(a, "general_manager"), s.hire(a, "admin"), s.hire(a, "admin"), s.hire(a, "driver")]); });
  const setRole = async (by: Person, who: Person, role: string) => {
    const now = await s.call<{ version: number }>("GET", `/staff/${who.membershipId}`, { token: a.owner.token });
    return s.call("PATCH", `/staff/${who.membershipId}`, { token: by.token, version: now.data.version, body: { roleId: a.roles[role] } });
  };
  it("refuses changing your own role, whoever you are", async () => {
    for (const who of [gm, admin, a.owner]) expect([who.email, (await setRole(who, who, "admin")).status]).toEqual([who.email, 403]);
  });
  it("refuses giving a role at or above your own", async () => {
    expect((await setRole(gm, driver, "admin")).status).toBe(403);
    expect((await setRole(gm, driver, "general_manager")).status).toBe(403);
    expect((await setRole(admin, driver, "owner")).status).toBe(403);
    for (const role of ["admin", "owner"]) expect((await s.call("POST", "/staff/invitations", { token: gm.token, body: { email: `${role}@join.test`, fullName: "Zoya", roleId: a.roles[role] } })).status).toBe(403);
    expect((await setRole(gm, driver, "store_executive")).status).toBe(200);
  });
  it("refuses acting on someone of the same or higher rank", async () => {
    for (const [by, who] of [[gm, admin], [admin, peer], [admin, a.owner]] as const)
      for (const action of ["deactivate", "reset-password", "unlock", "activate"])
        expect([action, (await s.call("POST", `/staff/${who.membershipId}/${action}`, { token: by.token })).status]).toEqual([action, 403]);
  });
  it("refuses a role with permissions you don't hold, or a rank you can't manage", async () => {
    expect((await s.call("POST", "/roles", { token: admin.token, body: { name: "Shadow", rank: 50, permissions: ["subscription.manage_settings"] } })).status).toBe(403);
    expect((await s.call("POST", "/roles", { token: admin.token, body: { name: "Shadow", rank: 90, permissions: [] } })).status).toBe(403);
    expect((await s.call("PUT", `/roles/${a.roles.admin}/permissions`, { token: admin.token, version: 1, body: { permissions: ["staff.view"] } })).status).toBe(403);
    expect((await s.call("PUT", `/roles/${a.roles.owner}/permissions`, { token: a.owner.token, version: 1, body: { permissions: ["staff.view"] } })).status).toBe(403);
  });
  it("applies a change on the very next request", async () => {
    const p = await s.hire(a, "admin");
    expect((await s.call("GET", "/audit-logs", { token: p.token })).status).toBe(200);
    expect((await setRole(a.owner, p, "driver")).status).toBe(200);
    expect((await s.call("GET", "/audit-logs", { token: p.token })).status).toBe(403);
    expect((await s.call("POST", `/staff/${p.membershipId}/deactivate`, { token: a.owner.token })).status).toBe(200);
    expect((await s.call("GET", "/me/preferences", { token: p.token })).status).toBe(403);
  });
  it("records refused attempts", async () => {
    expect((await s.auditOf(a.id, "access.denied")).some((x) => x.user_id === gm.userId)).toBe(true);
  });
});

it("always leaves a company one active owner, even when two leave at once", async () => {
  const c = await s.company(), second = await s.hire(c, "owner");
  const results = await Promise.all([
    s.call("POST", `/staff/${second.membershipId}/deactivate`, { token: c.owner.token }),
    s.call("POST", `/staff/${c.owner.membershipId}/deactivate`, { token: second.token }),
  ]);
  expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  const active = await s.ownerDb.transaction({}, (tx) => tx.selectFrom("memberships").select("id").where("tenant_id", "=", c.id).where("status", "=", "active").execute());
  expect(active).toHaveLength(1);
});

describe("plan and company status", () => {
  it("keeps to the plan's user limit when invitations arrive together", async () => {
    const c = await s.company({ maxUsers: 3 });
    // A different role each time: the same role would make them wait for its lock and hide a missing one here.
    const roles = ["driver", "admin", "hr_manager", "store_manager", "sales_manager", "event_manager"];
    const results = await Promise.all(roles.map((role, i) => s.call("POST", "/staff/invitations", { token: c.owner.token, body: { email: `n${i}@${c.slug}.test`, fullName: "Nina", roleId: c.roles[role] } })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(2);
    expect(results.find((r) => r.status === 403)?.error?.code).toBe("PLAN_LIMIT_REACHED");
  });
  it("closes a suspended company, and makes a lapsed trial read-only", async () => {
    const c = await s.company();
    await s.ownerDb.transaction({}, (tx) => tx.updateTable("subscriptions").set({ status: "trial", trial_ends_on: "2020-01-01" }).where("tenant_id", "=", c.id).execute());
    expect((await s.call("GET", "/staff", { token: c.owner.token })).status).toBe(200);
    expect((await s.call("POST", "/roles", { token: c.owner.token, body: { name: "X", rank: 5, permissions: [] } })).error?.code).toBe("SUBSCRIPTION_INACTIVE");
    await s.ownerDb.transaction({}, (tx) => tx.updateTable("tenants").set({ status: "suspended" }).where("id", "=", c.id).execute());
    expect((await s.call("GET", "/staff", { token: c.owner.token })).error?.code).toBe("SUBSCRIPTION_INACTIVE");
  });
});

it("does not hand out anything secret on sign-in", async () => {
  const r = await s.call("POST", "/auth/login", { body: { email: a.owner.email, password: PASSWORD } });
  expect(Object.keys(r.data).sort()).toEqual(["accessToken", "expiresIn"]);
});
