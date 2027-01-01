import { randomUUID } from "node:crypto";
import type { Config } from "../../config/config.js";
import type { Database, Tx } from "../../database/database.js";
import { audit } from "../../shared/audit.js";
import type { TenantCtx } from "../../shared/context.js";
import { AppError, notFound } from "../../shared/errors.js";
import { raise } from "../../shared/outbox.js";
import { paged } from "../../shared/query.js";
import { OWNER } from "../../shared/roles.js";
import { invitationToken, sha256 } from "../../shared/tokens.js";
import type { AuthService } from "../auth/auth.service.js";
import { versionConflict, type CompanyService } from "../company/company.service.js";
import type { RoleService } from "../roles/roles.service.js";
import * as repo from "./staff.repository.js";

export const INVITATION_HOURS = 72;
const shape = (s: NonNullable<Awaited<ReturnType<typeof repo.get>>>) => ({
  id: s.id, userId: s.user_id, email: s.email, fullName: s.full_name, phone: s.phone, status: s.status, createdAt: s.created_at.toISOString(), version: s.version,
  role: { id: s.role_id, key: s.role_key, name: s.role_name, rank: s.role_rank },
});
type Person = ReturnType<typeof shape>;
export type StaffService = ReturnType<typeof createStaffService>;

/** The rules that stop anyone raising their own access are in docs/SECURITY_DOCUMENTATION.md, section 5. */
export function createStaffService({ config, db, company, roles, auth }: { config: Config; db: Database; company: CompanyService; roles: RoleService; auth: AuthService }) {
  const find = async (tx: Tx, ctx: TenantCtx, id: string): Promise<Person> => { const p = await repo.get(tx, ctx.tenantId, id); if (!p) throw notFound("Person"); return shape(p); };

  async function manageable(tx: Tx, ctx: TenantCtx, id: string): Promise<Person> {
    const person = await find(tx, ctx, id);
    if (person.userId === ctx.userId) throw new AppError("FORBIDDEN", "You can't change your own access. Ask another administrator.");
    const bothOwners = person.role.key === OWNER && ctx.role.key === OWNER;
    if (person.role.rank >= ctx.role.rank && !bothOwners) throw new AppError("FORBIDDEN", "You can only manage people below your own role.");
    return person;
  }
  async function keepAnOwner(tx: Tx, ctx: TenantCtx, leaving: Person) {
    if (leaving.role.key !== OWNER) return;
    const others = (await repo.activeOwners(tx, ctx.tenantId)).filter((m) => m !== leaving.id);
    if (others.length === 0) throw new AppError("IN_USE", "A company must keep at least one active owner.");
  }

  const setStatus = (ctx: TenantCtx, id: string, status: "active" | "inactive") => db.transaction(ctx, async (tx) => {
    const before = await manageable(tx, ctx, id);
    if (before.status === status) return before;
    if (status === "inactive") await keepAnOwner(tx, ctx, before);
    else await company.requireSeat(tx, ctx.tenantId, "reactivate");
    await repo.update(tx, ctx.tenantId, id, { status, updated_by: ctx.userId });
    await audit(tx, ctx, { action: status === "active" ? "staff.activated" : "staff.deactivated", entityType: "staff", entityId: id, before: { status: before.status }, after: { status } });
    return find(tx, ctx, id);
  });

  return {
    list: (ctx: TenantCtx, q: repo.StaffQuery) => db.transaction(ctx, async (tx) => { const { rows, total } = await repo.list(tx, ctx.tenantId, q); return paged(rows.map(shape), q, total); }),
    get: (ctx: TenantCtx, id: string) => db.transaction(ctx, (tx) => find(tx, ctx, id)),
    activate: (ctx: TenantCtx, id: string) => setStatus(ctx, id, "active"),
    /** Takes effect on the person's next request. Their history stays. */
    deactivate: (ctx: TenantCtx, id: string) => setStatus(ctx, id, "inactive"),

    changeRole: (ctx: TenantCtx, id: string, version: number, roleId: string) => db.transaction(ctx, async (tx) => {
      const before = await manageable(tx, ctx, id);
      const role = await roles.requireAssignable(tx, ctx, roleId);
      if (role.key !== OWNER) await keepAnOwner(tx, ctx, before);
      if (!(await repo.update(tx, ctx.tenantId, id, { role_id: roleId, updated_by: ctx.userId }, version))) throw versionConflict();
      const after = await find(tx, ctx, id);
      await audit(tx, ctx, { action: "staff.role_changed", entityType: "staff", entityId: id, before: { role: before.role }, after: { role: after.role } });
      return after;
    }),
    unlock: (ctx: TenantCtx, id: string) => db.transaction(ctx, async (tx) => {
      const person = await manageable(tx, ctx, id);
      await auth.unlock(tx, person.email);
      await audit(tx, ctx, { action: "staff.unlocked", entityType: "staff", entityId: id });
      return person;
    }),
    /** Emails the person a link. An administrator never sees or sets someone else's password. */
    async sendPasswordReset(ctx: TenantCtx, id: string) {
      const person = await db.transaction(ctx, async (tx) => {
        const p = await manageable(tx, ctx, id);
        await audit(tx, ctx, { action: "staff.password_reset_sent", entityType: "staff", entityId: id });
        return p;
      });
      await auth.sendPasswordReset(person.email);
      return person;
    },

    invitations: (ctx: TenantCtx) => db.transaction(ctx, async (tx) => (await repo.invitations(tx, ctx.tenantId).execute())
      .map((i) => ({ id: i.id, email: i.email, fullName: i.full_name, roleName: i.role_name, expiresAt: i.expires_at.toISOString(), createdAt: i.created_at.toISOString() }))),
    invite: (ctx: TenantCtx, input: { email: string; fullName: string; roleId: string }) => db.transaction(ctx, async (tx) => {
      const role = await roles.requireAssignable(tx, ctx, input.roleId);
      if (await repo.isMember(tx, ctx.tenantId, input.email)) throw new AppError("DUPLICATE", "This person already belongs to your company.");
      await repo.closeExpired(tx, ctx.tenantId, input.email);
      await company.requireSeat(tx, ctx.tenantId, "invite");
      const id = randomUUID(), expiresAt = new Date(Date.now() + INVITATION_HOURS * 3_600_000);
      await repo.invite(tx, { id, tenant_id: ctx.tenantId, email: input.email, full_name: input.fullName, role_id: role.id, token_hash: sha256(invitationToken(config.tokenPepper, id)), expires_at: expiresAt, created_by: ctx.userId });
      await raise(tx, ctx, "staff.invited", { invitationId: id });
      await audit(tx, ctx, { action: "staff.invited", entityType: "invitation", entityId: id, after: { email: input.email, role: role.name } });
      return { id, email: input.email, fullName: input.fullName, roleName: role.name, expiresAt: expiresAt.toISOString(), createdAt: new Date().toISOString() };
    }),
    revokeInvitation: (ctx: TenantCtx, id: string) => db.transaction(ctx, async (tx) => {
      const invitation = await repo.invitations(tx, ctx.tenantId).where("i.id", "=", id).forUpdate("i").executeTakeFirst();
      if (!invitation) throw notFound("Invitation");
      if ((invitation.role_rank ?? 0) >= ctx.role.rank && ctx.role.key !== OWNER) throw new AppError("FORBIDDEN", "You can only manage people below your own role.");
      await repo.revoke(tx, ctx.tenantId, id);
      await audit(tx, ctx, { action: "staff.invitation_revoked", entityType: "invitation", entityId: id, before: { email: invitation.email } });
    }),
  };
}
