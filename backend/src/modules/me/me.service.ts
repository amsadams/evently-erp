import type { Database } from "../../database/database.js";
import type { TenantCtx, UserCtx } from "../../shared/context.js";
import { notFound } from "../../shared/errors.js";
import { legacyCodes } from "../../shared/permissions.js";
import * as repo from "./me.repository.js";

export type MeService = ReturnType<typeof createMeService>;

export function createMeService({ db }: { db: Database }) {
  return {
    /** `current` is null until a person in several companies chooses one. */
    async get(ctx: UserCtx, current: TenantCtx | null) {
      const { profile, companies } = await db.transaction({ userId: ctx.userId }, async (tx) => ({ profile: await repo.profile(tx, ctx.userId), companies: await repo.companies(tx, ctx.userId) }));
      return {
        id: ctx.userId, email: profile?.email ?? null, fullName: profile?.full_name ?? null, phone: profile?.phone ?? null, companies,
        current: current && {
          tenantId: current.tenantId, membershipId: current.membershipId, role: current.role,
          permissions: [...current.permissions], legacyPermissions: legacyCodes(current.permissions), modules: [...current.modules],
        },
      };
    },
    preferences: (ctx: TenantCtx) => db.transaction(ctx, async (tx) => ((await repo.preferences(tx, ctx.tenantId, ctx.userId)) ?? {}) as Record<string, unknown>),
    async savePreferences(ctx: TenantCtx, value: Record<string, unknown>) {
      await db.transaction(ctx, (tx) => repo.savePreferences(tx, ctx.tenantId, ctx.userId, value));
      return value;
    },
    sessions: (ctx: UserCtx) => db.transaction({ userId: ctx.userId }, async (tx) => (await repo.sessions(tx, ctx.userId))
      .map((s) => ({ id: s.id, createdAt: s.created_at.toISOString(), lastSeenAt: s.last_seen_at.toISOString(), ip: s.ip, device: s.user_agent, current: s.id === ctx.sessionId }))),
    async endSession(ctx: UserCtx, id: string) {
      if (!(await db.transaction({ userId: ctx.userId }, (tx) => repo.endSession(tx, ctx.userId, id)))) throw notFound("Session");
    },
  };
}
