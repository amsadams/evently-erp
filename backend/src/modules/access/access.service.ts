import { jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import type { Config } from "../../config/config.js";
import type { Database, Tx } from "../../database/database.js";
import type { RequestMeta, TenantCtx, UserCtx } from "../../shared/context.js";
import { AppError } from "../../shared/errors.js";
import { todayInIndia } from "../../shared/financial-year.js";
import { isModule } from "../../shared/modules.js";
import { isPermission } from "../../shared/permissions.js";
import * as repo from "./access.repository.js";

const claims = z.object({ sub: z.uuid(), session_id: z.uuid(), aal: z.string().optional() });
const signInAgain = () => new AppError("UNAUTHENTICATED", "Sign in to continue.");
const BAD_TOKEN = new Set(["ERR_JWT_EXPIRED", "ERR_JWT_CLAIM_VALIDATION_FAILED", "ERR_JWT_INVALID", "ERR_JWS_INVALID", "ERR_JWS_SIGNATURE_VERIFICATION_FAILED", "ERR_JOSE_ALG_NOT_ALLOWED", "ERR_JOSE_NOT_SUPPORTED", "ERR_JWKS_NO_MATCHING_KEY"]);
const SEEN_EVERY_MS = 5 * 60_000;

export type AccessService = ReturnType<typeof createAccessService>;

/** Turns a token into a person, and a person into someone with a role in one company. Read on every request, never cached. */
export function createAccessService({ config, db, platformDb, keys }: { config: Config; db: Database; platformDb: Database; keys: JWTVerifyGetKey }) {
  async function requireSession(tx: Tx, user: UserCtx, touch: boolean) {
    const session = await repo.session(tx, user.sessionId, user.userId);
    if (!session) throw signInAgain();
    if (touch && Date.now() - session.last_seen_at.getTime() > SEEN_EVERY_MS) await repo.seen(tx, session.id);
  }

  return {
    async verifyToken(header: string | undefined, meta: RequestMeta): Promise<UserCtx> {
      const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(header ?? "")?.[1];
      if (!token) throw signInAgain();
      let payload: unknown;
      try {
        ({ payload } = await jwtVerify(token, keys, { issuer: config.jwtIssuer, audience: config.jwtAudience, algorithms: ["ES256", "RS256"] }));
      } catch (error) {
        // Only a bad token means "sign in again". If the public keys can't be fetched, nobody should be signed out.
        if (!BAD_TOKEN.has((error as { code?: string }).code ?? "")) throw new AppError("UNAVAILABLE", "Sign-in can't be checked right now. Try again in a minute.");
        throw signInAgain();
      }
      const c = claims.safeParse(payload);
      if (!c.success) throw signInAgain();
      return { ...meta, userId: c.data.sub, sessionId: c.data.session_id, secondFactor: c.data.aal === "aal2" };
    },

    async signedIn(user: UserCtx): Promise<UserCtx> {
      await db.transaction(user, (tx) => requireSession(tx, user, true));
      return user;
    },

    /** The header only chooses between companies the person already belongs to. */
    tenant: (user: UserCtx, wanted: string | undefined, writes: boolean): Promise<TenantCtx> => db.transaction(user, async (tx) => {
      await requireSession(tx, user, true);
      const mine = await repo.memberships(tx, user.userId);
      if (!wanted && mine.length > 1) throw new AppError("TENANT_REQUIRED", "Choose a company first.");
      const membership = wanted ? mine.find((m) => m.tenant_id === wanted) : mine[0];
      if (!membership) throw new AppError("FORBIDDEN", "You don't have access to this company.");

      await repo.enterTenant(tx, membership.tenant_id);
      const c = await repo.company(tx, membership.tenant_id, membership.role_id);
      if (c.tenant?.status !== "active") throw new AppError("SUBSCRIPTION_INACTIVE", "This company's account is not active. Contact Evently support.");
      const lapsed = c.tenant.subscription === "cancelled" || (c.tenant.subscription === "trial" && (c.tenant.trial_ends_on ?? "") < todayInIndia());
      if (writes && lapsed) throw new AppError("SUBSCRIPTION_INACTIVE", "The subscription has ended. You can still view your data.");

      const plan = new Set(c.tenant.modules);
      return {
        ...user, tenantId: membership.tenant_id, membershipId: membership.id, role: c.role,
        permissions: new Set(c.permissions.filter(isPermission)), modules: new Set(c.modules.filter(isModule).filter((m) => plan.has(m))),
      };
    }),

    async platform(user: UserCtx): Promise<UserCtx> {
      const admin = await platformDb.transaction(user, async (tx) => { await requireSession(tx, user, false); return repo.isPlatformAdmin(tx, user.userId); });
      if (!admin) throw new AppError("FORBIDDEN", "You don't have permission to do this.");
      if (!user.secondFactor) throw new AppError("SECOND_FACTOR_REQUIRED", "Platform administration needs a second sign-in step.");
      return user;
    },
  };
}
