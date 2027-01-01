import type { Credential, DB, User } from "@/types";
import { mutate, useDB } from "@/stores/db";
import { useSession } from "@/stores/session";
import { passwordProblems, pbkdf2, randomHex, safeEqual, temporaryPassword } from "@/lib/auth/crypto";
import { staffChangeBlocked } from "@/lib/permissions";
import { uid } from "@/lib/utils";
import { authorize, logAudit } from "./core";
import { fail, ok, type Result } from "./events";

const GENERIC = "Incorrect email or password.";

function auditAs(userId: string, action: string, summary: string) {
  mutate((d) => {
    const prev = d.currentUserId; d.currentUserId = userId;
    logAudit(d, action, "Security", userId, summary);
    d.currentUserId = prev;
  });
}

export async function login(email: string, password: string, remember: boolean): Promise<Result<{ mustChange: boolean }>> {
  const db = useDB.getState();
  const user = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
  const cred = user && db.credentials.find((c) => c.userId === user.id);
  // Same work and same message whether or not the account exists (no user enumeration).
  if (!user || !cred) { await pbkdf2(password, "00".repeat(16), 120000); return fail(GENERIC); }
  if (!user.active) return fail("This account is deactivated. Contact your administrator.");
  if (cred.lockedUntil && new Date(cred.lockedUntil).getTime() > Date.now()) {
    const mins = Math.ceil((new Date(cred.lockedUntil).getTime() - Date.now()) / 60000);
    return fail(`Too many failed attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`);
  }
  const hash = await pbkdf2(password, cred.salt, cred.iterations);
  const { maxFailedAttempts, lockMinutes } = db.settings.security;
  if (!safeEqual(hash, cred.hash)) {
    let locked = false;
    mutate((d) => {
      const c = d.credentials.find((x) => x.userId === user.id)!;
      c.failedAttempts += 1;
      if (c.failedAttempts >= maxFailedAttempts) { c.lockedUntil = new Date(Date.now() + lockMinutes * 60000).toISOString(); c.failedAttempts = 0; locked = true; }
    });
    auditAs(user.id, "Login failed", `Failed sign-in for ${user.email}${locked ? " — account locked" : ""}`);
    return fail(locked ? `Too many failed attempts. The account is locked for ${lockMinutes} minutes.` : GENERIC);
  }
  mutate((d) => {
    const c = d.credentials.find((x) => x.userId === user.id)!;
    c.failedAttempts = 0; c.lockedUntil = undefined; c.lastLoginAt = new Date().toISOString();
    d.currentUserId = user.id;
    logAudit(d, "Login", "Security", user.id, `${user.name} signed in`);
  });
  const now = Date.now();
  useSession.getState().set({ userId: user.id, issuedAt: now, lastActive: now, remember, id: randomHex(12) });
  return ok({ mustChange: cred.mustChange });
}

export function logout(reason = "") {
  const s = useSession.getState().session;
  if (s) mutate((d) => { logAudit(d, reason ? "Auto sign-out" : "Logout", "Security", s.userId, reason || "Signed out"); });
  useSession.getState().set(null, reason);
}

export async function changePassword(current: string, next: string): Promise<Result> {
  const db = useDB.getState();
  const cred = db.credentials.find((c) => c.userId === db.currentUserId);
  if (!cred) return fail("No credentials for this account.");
  if (!safeEqual(await pbkdf2(current, cred.salt, cred.iterations), cred.hash)) return fail("Your current password is incorrect.");
  const problems = passwordProblems(next, db.settings.security.passwordMinLength);
  if (problems.length) return fail(`New password needs ${problems.join(", ")}.`);
  if (current === next) return fail("Choose a password you haven't used for this account.");
  const salt = randomHex(16);
  const hash = await pbkdf2(next, salt, 120000);
  mutate((d) => {
    const c = d.credentials.find((x) => x.userId === d.currentUserId)!;
    Object.assign(c, { salt, hash, iterations: 120000, mustChange: false, changedAt: new Date().toISOString() });
    logAudit(d, "Password changed", "Security", d.currentUserId, "Password changed by the user");
  });
  return ok(undefined);
}

async function newCredential(userId: string, password: string, mustChange: boolean): Promise<Credential> {
  const salt = randomHex(16);
  return { userId, salt, hash: await pbkdf2(password, salt, 120000), iterations: 120000, mustChange, failedAttempts: 0, changedAt: new Date().toISOString() };
}

/** Permission to manage staff, and enough access of one's own for this account and role. */
const staffDenied = (userId?: string, roleId?: string) => authorize("staff.manage") ?? staffChangeBlocked(useDB.getState() as unknown as DB & { currentUserId: string }, userId, roleId);

/** Creates a staff account with a one-time temporary password (shown once to the admin). */
export async function createStaff(input: Omit<User, "id" | "active">): Promise<Result<{ userId: string; tempPassword: string }>> {
  const denied = staffDenied(undefined, input.roleId); if (denied) return fail(denied);
  const db = useDB.getState();
  if (db.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) return fail("A user with this email already exists.");
  const id = uid("u");
  const tempPassword = temporaryPassword();
  const cred = await newCredential(id, tempPassword, true);
  mutate((d) => {
    d.users.push({ ...input, id, active: true });
    d.credentials.push(cred);
    logAudit(d, "Created", "Staff", id, `Staff account created for ${input.name}`);
  });
  return ok({ userId: id, tempPassword });
}

export async function resetPassword(userId: string): Promise<Result<string>> {
  const denied = staffDenied(userId); if (denied) return fail(denied);
  const temp = temporaryPassword();
  const cred = await newCredential(userId, temp, true);
  mutate((d) => {
    d.credentials = d.credentials.filter((c) => c.userId !== userId).concat(cred);
    logAudit(d, "Password reset", "Security", userId, `Password reset for ${d.users.find((u) => u.id === userId)?.name}`);
  });
  return ok(temp);
}

export function unlockAccount(userId: string): Result {
  const denied = staffDenied(userId); if (denied) return fail(denied);
  mutate((d) => { const c = d.credentials.find((x) => x.userId === userId); if (c) { c.lockedUntil = undefined; c.failedAttempts = 0; logAudit(d, "Unlocked", "Security", userId, "Account unlocked"); } });
  return ok(undefined);
}

export function setUserActive(userId: string, active: boolean): Result {
  const denied = staffDenied(userId); if (denied) return fail(denied);
  if (userId === useDB.getState().currentUserId && !active) return fail("You can't deactivate your own account.");
  mutate((d) => { const u = d.users.find((x) => x.id === userId); if (u) { u.active = active; logAudit(d, active ? "Activated" : "Deactivated", "Staff", userId, `${u.name} ${active ? "activated" : "deactivated"}`); } });
  return ok(undefined);
}

export function updateStaff(userId: string, patch: Partial<Pick<User, "name" | "email" | "phone" | "roleId" | "departmentId" | "designation">>): Result {
  const denied = staffDenied(userId, patch.roleId); if (denied) return fail(denied);
  const db = useDB.getState();
  if (patch.email && db.users.some((u) => u.id !== userId && u.email.toLowerCase() === patch.email!.toLowerCase())) return fail("Another user already uses this email.");
  mutate((d) => { const u = d.users.find((x) => x.id === userId); if (u) { Object.assign(u, patch); logAudit(d, "Updated", "Staff", userId, `Profile of ${u.name} updated`); } });
  return ok(undefined);
}
