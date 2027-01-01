import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { errors } from "jose";
import { createAccessService } from "../../src/modules/access/access.service.js";
import { invitationToken } from "../../src/shared/tokens.js";
import { ORIGIN, PASSWORD, startServer, type Company, type TestServer } from "../support/server.js";

let s: TestServer, c: Company;
beforeAll(async () => { s = await startServer(); c = await s.company(); });
afterAll(() => s.stop());

const browser = (cookie: string | null, extra: Record<string, string> = {}) => ({ cookie: (cookie ?? "").split(";")[0]!, origin: ORIGIN, "x-requested-with": "evently", ...extra });
const login = (email: string, password = PASSWORD, more = {}) => s.call<{ accessToken: string; expiresIn: number }>("POST", "/auth/login", { body: { email, password, ...more } });

describe("signing in", () => {
  it("returns a short token, and a refresh cookie that scripts can't read", async () => {
    const r = await login(c.owner.email, PASSWORD, { remember: true });
    expect(r.status).toBe(200);
    expect(r.data.expiresIn).toBe(900);
    expect(JSON.stringify(r.data)).not.toMatch(/refresh/i);
    for (const part of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/api/v1/auth", "Max-Age"]) expect(r.cookie).toContain(part);
    expect((await login(c.owner.email)).cookie).not.toContain("Max-Age");
  });
  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrong = await login(c.owner.email, "not the password"), unknown = await login("nobody@nowhere.test", "not the password");
    expect([wrong.status, wrong.error]).toEqual([401, unknown.error]);
    expect(wrong.error!.code).toBe("INVALID_CREDENTIALS");
    await login(c.owner.email);
  });
  it("locks after five failures, for unknown emails too, and an administrator can unlock", async () => {
    const person = await s.hire(c, "driver");
    for (let i = 0; i < 5; i++) expect((await login(person.email, "wrong password")).status).toBe(401);
    const locked = await login(person.email);
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(800);
    for (let i = 0; i < 5; i++) await login("ghost@nowhere.test", "wrong password");
    expect((await login("ghost@nowhere.test", "wrong password")).status).toBe(429);
    expect((await s.call("POST", `/staff/${person.membershipId}/unlock`, { token: c.owner.token })).status).toBe(200);
    expect((await login(person.email)).status).toBe(200);
  });
  it("counts failures that arrive together", async () => {
    await Promise.all(Array.from({ length: 5 }, () => login("burst@nowhere.test", "wrong password")));
    expect((await login("burst@nowhere.test", "wrong password")).status).toBe(429);
  });
  it("records the sign-in in the company's audit log", async () => {
    await login(c.owner.email);
    expect((await s.auditOf(c.id, "auth.signed_in")).at(-1)).toMatchObject({ user_id: c.owner.userId, ip: "127.0.0.1" });
  });
});

describe("tokens", () => {
  it("refuses missing, damaged, expired, foreign and unknown-session tokens", async () => {
    const session_id = crypto.randomUUID(), sub = c.owner.userId;
    const good = c.owner.token, i = good.length - 20;
    const bad = [undefined, "nonsense", good.slice(0, i) + (good[i] === "A" ? "B" : "A") + good.slice(i + 1),
      await s.identity.token({ sub, session_id }), // correctly signed, but never issued through this API
      await s.identity.token({ sub, session_id }, { expiresIn: "-1m" }),
      await s.identity.token({ sub, session_id }, { issuer: "http://elsewhere" }),
      await s.identity.token({ sub, session_id }, { audience: "other" })];
    for (const token of bad) expect(await s.call("GET", "/me", { token })).toMatchObject({ status: 401, error: { code: "UNAUTHENTICATED" } });
  });
  it("refreshes, and refuses the old refresh token", async () => {
    const first = await login(c.owner.email);
    const second = await s.call<{ accessToken: string }>("POST", "/auth/refresh", { headers: browser(first.cookie) });
    expect(second.status).toBe(200);
    expect((await s.call("GET", "/me", { token: second.data.accessToken })).status).toBe(200);
    expect((await s.call("POST", "/auth/refresh", { headers: browser(first.cookie) })).status).toBe(401);
  });
  it("blocks refresh and sign-out from another site", async () => {
    const { cookie } = await login(c.owner.email);
    for (const path of ["/auth/refresh", "/auth/logout"]) {
      expect((await s.call("POST", path, { headers: browser(cookie, { origin: "http://evil.test" }) })).status).toBe(403);
      expect((await s.call("POST", path, { headers: { cookie: cookie!.split(";")[0]!, origin: ORIGIN } })).status).toBe(403);
    }
  });
  it("ends at once on sign-out, without waiting for the token to expire", async () => {
    const r = await login(c.owner.email);
    expect((await s.call("POST", "/auth/logout", { headers: browser(r.cookie) })).status).toBe(200);
    expect((await s.call("GET", "/me", { token: r.data.accessToken })).status).toBe(401);
    expect((await s.call("POST", "/auth/refresh", { headers: browser(r.cookie) })).status).toBe(401);
  });
  it("lists a person's sessions and ends one of them", async () => {
    const me = await s.hire(c, "driver"), other = await login(me.email);
    const list = await s.call<{ id: string; current: boolean }[]>("GET", "/me/sessions", { token: me.token });
    expect(list.data.filter((x) => x.current)).toHaveLength(1);
    const target = list.data.find((x) => !x.current)!;
    expect((await s.call("DELETE", `/me/sessions/${target.id}`, { token: c.owner.token })).status).toBe(404);
    expect((await s.call("DELETE", `/me/sessions/${target.id}`, { token: me.token })).status).toBe(200);
    expect((await s.call("GET", "/me", { token: other.data.accessToken })).status).toBe(401);
    expect((await s.call("GET", "/me", { token: me.token })).status).toBe(200);
  });
});

it("does not sign people out when the public keys can't be fetched", async () => {
  const broken = createAccessService({ ...s.services, keys: () => Promise.reject(new errors.JOSEError("Expected 200 OK from the JSON Web Key Set HTTP response")) });
  const meta = { ip: null, userAgent: null, correlationId: "test" };
  await expect(broken.verifyToken(`Bearer ${c.owner.token}`, meta)).rejects.toMatchObject({ code: "UNAVAILABLE" });
});

describe("passwords", () => {
  it("changes with the current password, and ends the other sessions", async () => {
    const me = await s.hire(c, "driver"), other = await login(me.email);
    expect((await s.call("POST", "/auth/password/change", { token: me.token, body: { currentPassword: "wrong password", newPassword: "another good one" } })).error?.code).toBe("INVALID_CREDENTIALS");
    expect((await s.call("POST", "/auth/password/change", { token: me.token, body: { currentPassword: PASSWORD, newPassword: "short" } })).status).toBe(422);
    expect((await s.call("POST", "/auth/password/change", { token: me.token, body: { currentPassword: PASSWORD, newPassword: "another good one" } })).status).toBe(200);
    expect((await s.call("GET", "/me", { token: other.data.accessToken })).status).toBe(401);
    expect((await s.call("GET", "/me", { token: me.token })).status).toBe(200);
    expect((await login(me.email)).status).toBe(401);
  });
  it("resets by email link, once, and ends every session", async () => {
    const me = await s.hire(c, "driver");
    const known = await s.call("POST", "/auth/password/forgot", { body: { email: me.email } }), unknown = await s.call("POST", "/auth/password/forgot", { body: { email: "nobody@nowhere.test" } });
    expect([known.status, known.data]).toEqual([202, unknown.data]);
    const { token } = s.identity.resetRequests.find((r) => r.email === me.email)!;
    expect((await s.call("POST", "/auth/password/reset", { body: { token, newPassword: "another good one" } })).status).toBe(200);
    expect((await s.call("GET", "/me", { token: me.token })).status).toBe(401);
    expect((await s.call("POST", "/auth/password/reset", { body: { token, newPassword: "a third good one" } })).status).toBe(401);
  });
});

describe("invitations", () => {
  const invite = async (email: string, role = "driver") => {
    const r = await s.call<{ id: string }>("POST", "/staff/invitations", { token: c.owner.token, body: { email, fullName: "New Person", roleId: c.roles[role] } });
    return { ...r, token: invitationToken(s.config.tokenPepper, r.data.id) };
  };
  const accept = (token: string, password = PASSWORD) => s.call("POST", "/auth/invitations/accept", { body: { token, password } });

  it("emails a link, works once, and never shows or stores the token", async () => {
    const { data, token } = await invite("Fresh.Face@join.test");
    expect(JSON.stringify(data)).not.toContain(token);
    await s.drain();
    expect(s.mail.find((m) => m.to === "fresh.face@join.test")?.text).toContain(encodeURIComponent(token));
    const stored = await s.ownerDb.transaction({}, (tx) => tx.selectFrom("outbox_events").select("payload").where("tenant_id", "=", c.id).execute());
    expect(JSON.stringify(stored)).not.toContain(token.split(".")[1]);
    expect((await accept(token)).status).toBe(200);
    expect((await accept(token)).status).toBe(404);
  });
  it("refuses a guessed, expired or withdrawn invitation in the same way", async () => {
    const expired = await invite("late@join.test"), withdrawn = await invite("unwanted@join.test"), id = (await invite("guess@join.test")).data.id;
    await s.ownerDb.transaction({}, (tx) => tx.updateTable("invitations").set({ expires_at: new Date(0) }).where("id", "=", expired.data.id).execute());
    expect((await s.call("POST", `/staff/invitations/${withdrawn.data.id}/revoke`, { token: c.owner.token })).status).toBe(200);
    for (const t of [expired.token, withdrawn.token, `${id}.${"A".repeat(43)}`, "nonsense"]) expect(await accept(t)).toMatchObject({ status: 404, error: { code: "NOT_FOUND" } });
  });
  it("lets someone with an account join a second company, but only with their own password", async () => {
    const other = await s.company();
    const r = await s.call<{ id: string }>("POST", "/staff/invitations", { token: other.owner.token, body: { email: c.owner.email, fullName: "Olive", roleId: other.roles.driver } });
    const token = invitationToken(s.config.tokenPepper, r.data.id);
    expect((await accept(token, "a password I made up")).status).toBe(401);
    expect((await accept(token)).status).toBe(200);
    const me = await s.call<{ companies: unknown[]; current: unknown }>("GET", "/me", { token: c.owner.token });
    expect(me.data.companies).toHaveLength(2);
    expect(me.data.current).toBeNull();
    expect((await s.call("GET", "/staff", { token: c.owner.token })).error?.code).toBe("TENANT_REQUIRED");
    expect((await s.call("GET", "/staff", { token: c.owner.token, tenant: c.id })).status).toBe(200);
    expect((await s.call("GET", "/staff", { token: c.owner.token, tenant: other.id })).status).toBe(403); // only a driver there
    await s.ownerDb.transaction({}, (tx) => tx.updateTable("memberships").set({ status: "inactive" }).where("tenant_id", "=", other.id).where("user_id", "=", c.owner.userId).execute());
  });
});

it("limits sign-in attempts by address", async () => {
  const limited = await startServer({ rateLimits: true });
  const codes = [];
  for (let i = 0; i < 11; i++) codes.push((await limited.call("POST", "/auth/login", { body: { email: `p${i}@nowhere.test`, password: "wrong password" } })).status);
  expect(codes.slice(0, 10)).toEqual(Array(10).fill(401));
  expect(codes[10]).toBe(429);
  await limited.stop();
});
