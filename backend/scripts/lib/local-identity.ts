import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import type { IdentityProvider, SignedIn } from "../../src/integrations/identity/identity.js";

export const LOCAL_ISSUER = "http://local-identity";
interface Account { id: string; password: string; secondFactor: boolean }
interface Session { userId: string; refreshToken: string }

/**
 * Stands in for Supabase Auth in tests and local development. It lives outside src, so it can't be
 * part of a production build. Passwords are kept as plain text: use made-up ones only.
 */
export class LocalIdentity implements IdentityProvider {
  readonly accounts = new Map<string, Account>();
  private readonly sessions = new Map<string, Session>();
  private readonly resets = new Map<string, string>();
  readonly resetRequests: { email: string; token: string }[] = [];

  private constructor(private readonly key: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"], private readonly publicKey: JWK, private readonly file?: string) {
    if (file && existsSync(file)) for (const [email, a] of Object.entries(JSON.parse(readFileSync(file, "utf8")) as Record<string, Account>)) this.accounts.set(email, a);
  }
  static async create(file?: string) {
    const { privateKey, publicKey } = await generateKeyPair("ES256", { extractable: true });
    return new LocalIdentity(privateKey, { ...(await exportJWK(publicKey)), alg: "ES256", kid: "local" }, file);
  }
  get keys() { return createLocalJWKSet({ keys: [this.publicKey] }); }
  private save() { if (this.file) writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.accounts), null, 2)); }

  async token(claims: { sub: string; session_id: string; aal?: string }, options: { expiresIn?: string; issuer?: string; audience?: string } = {}) {
    return new SignJWT({ session_id: claims.session_id, aal: claims.aal ?? "aal1" }).setProtectedHeader({ alg: "ES256", kid: "local" }).setSubject(claims.sub)
      .setIssuer(options.issuer ?? LOCAL_ISSUER).setAudience(options.audience ?? "authenticated").setIssuedAt().setExpirationTime(options.expiresIn ?? "15m").sign(this.key);
  }
  private async open(sessionId: string, userId: string): Promise<SignedIn> {
    const refreshToken = randomUUID();
    this.sessions.set(sessionId, { userId, refreshToken });
    const account = [...this.accounts.values()].find((a) => a.id === userId);
    return { userId, sessionId, accessToken: await this.token({ sub: userId, session_id: sessionId, aal: account?.secondFactor ? "aal2" : "aal1" }), refreshToken, expiresIn: 900 };
  }

  async signIn(email: string, password: string) {
    const a = this.accounts.get(email);
    return a?.password === password ? this.open(randomUUID(), a.id) : null;
  }
  async refresh(refreshToken: string) {
    const found = [...this.sessions].find(([, s]) => s.refreshToken === refreshToken);
    return found ? this.open(found[0], found[1].userId) : null;
  }
  signOut(accessToken: string) {
    const { session_id } = JSON.parse(Buffer.from(accessToken.split(".")[1]!, "base64url").toString()) as { session_id: string };
    this.sessions.delete(session_id);
    return Promise.resolve();
  }
  createUser(user: { email: string; password: string }) {
    if (this.accounts.has(user.email)) return Promise.resolve("exists" as const);
    const account = { id: randomUUID(), password: user.password, secondFactor: false };
    this.accounts.set(user.email, account);
    this.save();
    return Promise.resolve({ userId: account.id });
  }
  setPassword(userId: string, password: string) {
    for (const a of this.accounts.values()) if (a.id === userId) a.password = password;
    this.save();
    return Promise.resolve();
  }
  requestPasswordReset(email: string) {
    if (this.accounts.has(email)) {
      const token = randomUUID();
      this.resets.set(token, email);
      this.resetRequests.push({ email, token });
    }
    return Promise.resolve();
  }
  async resetPassword(token: string, password: string) {
    const account = this.accounts.get(this.resets.get(token) ?? "");
    if (!account) return null;
    this.resets.delete(token);
    await this.setPassword(account.id, password);
    return { userId: account.id };
  }
}
