import { createClient, type Session } from "@supabase/supabase-js";
import { decodeJwt } from "jose";
import { AppError } from "../../shared/errors.js";
import type { IdentityProvider, SignedIn } from "./identity.js";

const unavailable = () => new AppError("UNAVAILABLE", "Sign-in is not available right now. Try again in a minute.");
function signedIn(session: Session): SignedIn {
  return {
    userId: session.user.id, sessionId: String(decodeJwt(session.access_token).session_id),
    accessToken: session.access_token, refreshToken: session.refresh_token, expiresIn: session.expires_in,
  };
}

/**
 * NOT YET RUN AGAINST A REAL SUPABASE PROJECT. Tests use a local stand-in.
 * One of the two files allowed to hold the secret key, which bypasses row level security.
 */
export function createSupabaseIdentity(o: { url: string; publishableKey: string; secretKey: string; resetUrl: string }): IdentityProvider {
  const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
  // A new client for each call: the client remembers its last session, which must never pass between people.
  const visitor = () => createClient(o.url, o.publishableKey, { auth }).auth;
  const admin = createClient(o.url, o.secretKey, { auth }).auth.admin;
  const refused = (error: { status?: number | undefined }) => error.status !== undefined && error.status >= 400 && error.status < 500 && error.status !== 429;

  return {
    async signIn(email, password) {
      const { data, error } = await visitor().signInWithPassword({ email, password });
      if (error) { if (refused(error)) return null; throw unavailable(); }
      return signedIn(data.session);
    },
    async refresh(refreshToken) {
      const { data, error } = await visitor().refreshSession({ refresh_token: refreshToken });
      if (error) { if (refused(error)) return null; throw unavailable(); }
      return data.session ? signedIn(data.session) : null;
    },
    async signOut(accessToken) {
      const { error } = await admin.signOut(accessToken, "local");
      if (error && !refused(error)) throw unavailable();
    },
    async createUser({ email, password, fullName }) {
      // The invitation link already proved the address, so no second confirmation is sent.
      const { data, error } = await admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
      if (error?.code === "email_exists") return "exists";
      if (error?.code === "weak_password") throw new AppError("VALIDATION_FAILED", "Choose a stronger password.", [{ path: "password", message: "Choose a stronger password." }]);
      if (error) throw unavailable();
      return { userId: data.user.id };
    },
    async setPassword(userId, password) {
      const { error } = await admin.updateUserById(userId, { password });
      if (error?.code === "weak_password") throw new AppError("VALIDATION_FAILED", "Choose a stronger password.", [{ path: "newPassword", message: "Choose a stronger password." }]);
      if (error) throw unavailable();
    },
    async requestPasswordReset(email) {
      const { error } = await visitor().resetPasswordForEmail(email, { redirectTo: o.resetUrl });
      if (error && !refused(error)) throw unavailable();
    },
    async resetPassword(token, password) {
      const { data, error } = await visitor().verifyOtp({ type: "recovery", token_hash: token });
      if (error) { if (refused(error)) return null; throw unavailable(); }
      if (!data.user) return null;
      await this.setPassword(data.user.id, password);
      return { userId: data.user.id };
    },
  };
}
