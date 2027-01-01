import type { Config } from "../../config/config.js";
import { sql } from "kysely";
import type { Database, Tx } from "../../database/database.js";
import type { IdentityProvider, SignedIn } from "../../integrations/identity/identity.js";
import { audit } from "../../shared/audit.js";
import type { RequestMeta, UserCtx } from "../../shared/context.js";
import { AppError, notFound } from "../../shared/errors.js";
import type { Logger } from "../../shared/logger.js";
import { sha256 } from "../../shared/tokens.js";
import type { CompanyService } from "../company/company.service.js";
import * as repo from "./auth.repository.js";

const wrong = () => new AppError("INVALID_CREDENTIALS", "The email or password is not correct.");
const expired = () => new AppError("UNAUTHENTICATED", "Sign in to continue.");

export type AuthService = ReturnType<typeof createAuthService>;

export function createAuthService({ config, db, identity, company, logger }: { config: Config; db: Database; identity: IdentityProvider; company: CompanyService; logger: Logger }) {
  const key = (email: string) => sha256(`${config.tokenPepper}:${email}`);

  /** Checks a password with lockout. Unknown emails are counted too, so a lockout doesn't reveal an account. */
  async function checkPassword(email: string, password: string): Promise<SignedIn> {
    const locked = await db.transaction({}, (tx) => repo.lockedUntil(tx, key(email)));
    if (locked) {
      const seconds = Math.max(1, Math.ceil((locked.getTime() - Date.now()) / 1000));
      throw new AppError("RATE_LIMITED", "Too many wrong attempts. Try again in 15 minutes, or ask your administrator to unlock you.", undefined, seconds);
    }
    const signedIn = await identity.signIn(email, password);
    await db.transaction({}, async (tx) => { await (signedIn ? repo.clearFailures(tx, key(email)) : repo.addFailure(tx, key(email))); });
    if (!signedIn) throw wrong();
    return signedIn;
  }

  /** A person may be in several companies. Each one's audit log records the sign-in. */
  async function auditEverywhere(tx: Tx, userId: string, meta: RequestMeta, action: string) {
    for (const tenantId of await repo.companiesOf(tx, userId)) {
      await sql`select set_config('app.tenant_id', ${tenantId}, true)`.execute(tx);
      await audit(tx, { tenantId, userId, ip: meta.ip, correlationId: meta.correlationId }, { action, entityType: "user", entityId: userId });
    }
  }

  return {
    async login(meta: RequestMeta, input: { email: string; password: string }): Promise<SignedIn> {
      const signedIn = await checkPassword(input.email, input.password);
      await db.transaction({ userId: signedIn.userId }, async (tx) => {
        await repo.openSession(tx, signedIn.sessionId, signedIn.userId, meta);
        await auditEverywhere(tx, signedIn.userId, meta, "auth.signed_in");
      });
      return signedIn;
    },

    async refresh(refreshToken: string | undefined): Promise<SignedIn> {
      const signedIn = refreshToken ? await identity.refresh(refreshToken) : null;
      if (!signedIn) throw expired();
      if (await db.transaction({ userId: signedIn.userId }, (tx) => repo.sessionIsOpen(tx, signedIn.sessionId))) return signedIn;
      await identity.signOut(signedIn.accessToken); // ended here, so end it at the provider as well
      throw expired();
    },

    async logout(meta: RequestMeta, refreshToken: string | undefined): Promise<void> {
      const signedIn = refreshToken ? await identity.refresh(refreshToken) : null;
      if (!signedIn) return;
      await db.transaction({ userId: signedIn.userId }, async (tx) => {
        await repo.endSessions(tx, signedIn.userId, { only: signedIn.sessionId });
        await auditEverywhere(tx, signedIn.userId, meta, "auth.signed_out");
      });
      await identity.signOut(signedIn.accessToken);
    },

    async changePassword(ctx: UserCtx, input: { currentPassword: string; newPassword: string }): Promise<void> {
      const email = await db.transaction(ctx, (tx) => repo.emailOf(tx, ctx.userId));
      if (!email) throw notFound("Profile");
      const check = await checkPassword(email, input.currentPassword);
      await identity.signOut(check.accessToken); // that sign-in was only to check the password
      await identity.setPassword(ctx.userId, input.newPassword);
      await db.transaction(ctx, async (tx) => {
        await repo.endSessions(tx, ctx.userId, { except: ctx.sessionId });
        await auditEverywhere(tx, ctx.userId, ctx, "auth.password_changed");
      });
    },

    /** Returns before the email is sent, so the time taken doesn't reveal whether the account exists. */
    forgotPassword(email: string): void {
      identity.requestPasswordReset(email).catch((err: unknown) => logger.error({ err }, "password reset email failed"));
    },

    async resetPassword(meta: RequestMeta, input: { token: string; newPassword: string }): Promise<void> {
      const user = await identity.resetPassword(input.token, input.newPassword);
      if (!user) throw new AppError("INVALID_CREDENTIALS", "This link has expired or was already used. Ask for a new one.");
      await db.transaction({ userId: user.userId }, async (tx) => {
        await repo.endSessions(tx, user.userId);
        await auditEverywhere(tx, user.userId, meta, "auth.password_reset");
      });
    },

    async acceptInvitation(meta: RequestMeta, input: { token: string; password: string }): Promise<void> {
      const tokenHash = sha256(input.token);
      const invitation = await db.transaction({ tokenHash }, (tx) => repo.openInvitation(tx, tokenHash));
      if (!invitation?.role_id) throw notFound("Invitation");
      const { id, tenant_id: tenantId, email, full_name, role_id } = invitation;

      // Someone who already has an account must know its password. An invitation can't be used to take it over.
      const created = await identity.createUser({ email, password: input.password, fullName: full_name });
      let userId: string;
      if (created === "exists") {
        const check = await checkPassword(email, input.password);
        await identity.signOut(check.accessToken);
        userId = check.userId;
      } else userId = created.userId;

      await db.transaction({ tenantId, userId, tokenHash }, async (tx) => {
        if (!(await repo.useInvitation(tx, id))) throw notFound("Invitation");
        await company.requireSeat(tx, tenantId, "accept");
        await repo.ensureProfile(tx, { id: userId, email, full_name });
        const membershipId = await repo.join(tx, { tenant_id: tenantId, user_id: userId, role_id });
        if (!membershipId) throw new AppError("DUPLICATE", "You already belong to this company.");
        await audit(tx, { tenantId, userId, ip: meta.ip, correlationId: meta.correlationId }, { action: "staff.joined", entityType: "staff", entityId: membershipId, after: { email, roleId: role_id } });
      });
    },

    unlock: (tx: Tx, email: string) => repo.clearFailures(tx, key(email)),
    sendPasswordReset: (email: string) => identity.requestPasswordReset(email),
  };
}
