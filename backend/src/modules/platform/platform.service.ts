import { randomUUID } from "node:crypto";
import type { Config } from "../../config/config.js";
import type { Database } from "../../database/database.js";
import { audit } from "../../shared/audit.js";
import type { UserCtx } from "../../shared/context.js";
import { AppError, invalid, notFound } from "../../shared/errors.js";
import { todayInIndia } from "../../shared/financial-year.js";
import { MODULES, missingDependencies, type ModuleKey } from "../../shared/modules.js";
import { raise } from "../../shared/outbox.js";
import { paged } from "../../shared/query.js";
import { invitationToken, sha256 } from "../../shared/tokens.js";
import { INVITATION_HOURS } from "../staff/staff.service.js";
import * as repo from "./platform.repository.js";

interface Actor { userId: string | null; ip: string | null; correlationId: string | null }
export interface NewTenant { name: string; slug: string; planId: string; trialDays: number | null; modules: ModuleKey[]; owner: { email: string; fullName: string } }
export type PlatformService = ReturnType<typeof createPlatformService>;

/** Uses its own database role, which can set a company up but can't read its business records. */
export function createPlatformService({ config, platformDb: db }: { config: Config; platformDb: Database }) {
  const note = (a: Actor) => ({ user_id: a.userId, ip: a.ip, correlation_id: a.correlationId });

  const setStatus = (ctx: UserCtx, id: string, to: "active" | "suspended", reason: string) => db.transaction({ userId: ctx.userId, tenantId: id }, async (tx) => {
    const from = to === "active" ? "suspended" : "active", action = to === "active" ? "company.reactivated" : "company.suspended";
    if (!(await repo.setStatus(tx, id, from, to, ctx.userId))) {
      if (!(await repo.tenantExists(tx, id))) throw notFound("Company");
      throw new AppError("INVALID_TRANSITION", `Only ${from === "active" ? "an active" : "a suspended"} company can be changed this way.`);
    }
    // The company sees this in its own log too.
    await audit(tx, { ...ctx, tenantId: id }, { action, entityType: "company", entityId: id, reason });
    await repo.log(tx, { ...note(ctx), action, subject_id: id, details: { reason } });
    return { id, status: to };
  });

  return {
    plans: (ctx: UserCtx) => db.transaction({ userId: ctx.userId }, async (tx) => (await repo.plans(tx)).map((p) => ({ id: p.id, code: p.code, name: p.name, maxUsers: p.max_users, maxStorageBytes: p.max_storage_bytes, modules: p.modules, isActive: p.is_active }))),
    createPlan: (ctx: Actor, input: { code: string; name: string; maxUsers: number | null; maxStorageBytes: number | null; modules: ModuleKey[] }) => db.transaction({ userId: ctx.userId }, async (tx) => {
      const { id } = await repo.insertPlan(tx, { code: input.code, name: input.name, max_users: input.maxUsers, max_storage_bytes: input.maxStorageBytes, modules: input.modules });
      await repo.log(tx, { ...note(ctx), action: "plan.created", subject_id: id, details: input });
      return { id, ...input, isActive: true };
    }),

    tenants: (ctx: UserCtx, q: { page: number; pageSize: number }) => db.transaction({ userId: ctx.userId }, async (tx) => paged(
      (await repo.tenants(tx, q.pageSize, (q.page - 1) * q.pageSize)).map((t) => ({ id: t.id, slug: t.slug, name: t.name, status: t.status, createdAt: t.created_at.toISOString(), plan: t.plan, subscription: t.subscription, trialEndsOn: t.trial_ends_on })),
      q, await repo.countTenants(tx))),
    /** One transaction: a company exists complete, with its owner invited, or not at all. */
    createTenant(ctx: Actor, input: NewTenant) {
      const id = randomUUID(), invitationId = randomUUID(), chosen = new Set<string>(input.modules);
      for (const key of input.modules) {
        const missing = missingDependencies(key, chosen);
        if (missing.length > 0) throw new AppError("DEPENDENCY_MISSING", `${MODULES[key].name} also needs ${missing.map((m) => MODULES[m].name).join(", ")}.`);
      }
      return db.transaction({ userId: ctx.userId, tenantId: id }, async (tx) => {
        const plan = await repo.plan(tx, input.planId);
        if (!plan) throw invalid("planId", "Choose an active plan.");
        if (input.modules.some((m) => !plan.modules.includes(m))) throw new AppError("PLAN_LIMIT_REACHED", "This plan doesn't include every chosen module.");
        const trialEndsOn = input.trialDays === null ? null : todayInIndia(new Date(Date.now() + input.trialDays * 86_400_000));
        const { ownerRoleId } = await repo.createTenant(tx, { id, name: input.name, slug: input.slug, by: ctx.userId, planId: input.planId, trialEndsOn, modules: input.modules });
        await repo.invite(tx, {
          id: invitationId, tenant_id: id, email: input.owner.email, full_name: input.owner.fullName, role_id: ownerRoleId,
          token_hash: sha256(invitationToken(config.tokenPepper, invitationId)), expires_at: new Date(Date.now() + INVITATION_HOURS * 3_600_000),
        });
        const tenantCtx = { tenantId: id, userId: ctx.userId, ip: ctx.ip, correlationId: ctx.correlationId };
        await raise(tx, tenantCtx, "staff.invited", { invitationId });
        await audit(tx, tenantCtx, { action: "company.created", entityType: "company", entityId: id, after: { name: input.name, slug: input.slug, modules: input.modules } });
        await repo.log(tx, { ...note(ctx), action: "company.created", subject_id: id, details: { name: input.name, slug: input.slug, planId: input.planId } });
        return { id, slug: input.slug, invitationId };
      });
    },
    suspend: (ctx: UserCtx, id: string, reason: string) => setStatus(ctx, id, "suspended", reason),
    reactivate: (ctx: UserCtx, id: string, reason: string) => setStatus(ctx, id, "active", reason),
    setSubscription: (ctx: UserCtx, id: string, input: { planId: string; status: string; trialEndsOn: string | null; currentPeriodEnd: string | null }) => db.transaction({ userId: ctx.userId, tenantId: id }, async (tx) => {
      if (!(await repo.plan(tx, input.planId))) throw invalid("planId", "Choose an active plan.");
      if (!(await repo.setSubscription(tx, id, { plan_id: input.planId, status: input.status, trial_ends_on: input.trialEndsOn, current_period_end: input.currentPeriodEnd }))) throw notFound("Company");
      await audit(tx, { ...ctx, tenantId: id }, { action: "subscription.changed", entityType: "subscription", entityId: id, after: input });
      await repo.log(tx, { ...note(ctx), action: "subscription.changed", subject_id: id, details: input });
      return { id, ...input };
    }),
  };
}
