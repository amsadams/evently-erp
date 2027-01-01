export interface SignedIn { userId: string; sessionId: string; accessToken: string; refreshToken: string; expiresIn: number }

/** What Evently needs from the service that holds passwords. Supabase Auth in every deployed environment. */
export interface IdentityProvider {
  /** Null when the email or password is wrong. */
  signIn(email: string, password: string): Promise<SignedIn | null>;
  /** Null when the refresh token is unknown, used or expired. */
  refresh(refreshToken: string): Promise<SignedIn | null>;
  signOut(accessToken: string): Promise<void>;
  createUser(user: { email: string; password: string; fullName: string }): Promise<{ userId: string } | "exists">;
  setPassword(userId: string, password: string): Promise<void>;
  /** Sends the email if the account exists, and says nothing either way. */
  requestPasswordReset(email: string): Promise<void>;
  resetPassword(token: string, password: string): Promise<{ userId: string } | null>;
}
