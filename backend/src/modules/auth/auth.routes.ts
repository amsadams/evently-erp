import type { CookieOptions, Request, Response } from "express";
import type { Config } from "../../config/config.js";
import { route } from "../../http/route.js";
import type { SignedIn } from "../../integrations/identity/identity.js";
import type { AuthService } from "./auth.service.js";
import * as schema from "./auth.schemas.js";

const COOKIE = "evently_refresh", REMEMBER = "evently_remember", THIRTY_DAYS = 30 * 24 * 3600 * 1000;

export function authRoutes({ auth, config }: { auth: AuthService; config: Config }) {
  const options: CookieOptions = { httpOnly: true, secure: true, sameSite: "strict", path: "/api/v1/auth", ...(config.cookieDomain ? { domain: config.cookieDomain } : {}) };
  const cookies = (req: Request) => req.cookies as Record<string, string | undefined>;
  const send = (res: Response, s: SignedIn, remember: boolean) => {
    const o = remember ? { ...options, maxAge: THIRTY_DAYS } : options;
    res.cookie(COOKIE, s.refreshToken, o);
    if (remember) res.cookie(REMEMBER, "1", o);
    return { accessToken: s.accessToken, expiresIn: s.expiresIn };
  };
  const clear = (res: Response) => { res.clearCookie(COOKIE, options); res.clearCookie(REMEMBER, options); };

  return [
    route({ method: "POST", path: "/auth/login", summary: "Sign in", access: "public", guarded: true, body: schema.login, response: schema.tokens,
      handler: async ({ ctx, body, res }) => send(res, await auth.login(ctx, body), body.remember) }),
    route({ method: "POST", path: "/auth/refresh", summary: "Get a new access token", access: "public", cookie: true, response: schema.tokens,
      handler: async ({ req, res }) => {
        try { return send(res, await auth.refresh(cookies(req)[COOKIE]), cookies(req)[REMEMBER] === "1"); } catch (error) { clear(res); throw error; }
      } }),
    route({ method: "POST", path: "/auth/logout", summary: "Sign out of this session", access: "public", cookie: true, response: schema.done,
      handler: async ({ ctx, req, res }) => { await auth.logout(ctx, cookies(req)[COOKIE]); clear(res); return schema.OK; } }),
    route({ method: "POST", path: "/auth/password/forgot", summary: "Ask for a reset email", access: "public", guarded: true, status: 202, body: schema.forgot, response: schema.done,
      handler: ({ body }) => { auth.forgotPassword(body.email); return Promise.resolve(schema.OK); } }),
    route({ method: "POST", path: "/auth/password/reset", summary: "Set a new password from the emailed link", access: "public", guarded: true, body: schema.reset, response: schema.done,
      handler: async ({ ctx, body }) => { await auth.resetPassword(ctx, body); return schema.OK; } }),
    route({ method: "POST", path: "/auth/password/change", summary: "Change your own password", access: "signed-in", guarded: true, body: schema.change, response: schema.done,
      handler: async ({ ctx, body }) => { await auth.changePassword(ctx, body); return schema.OK; } }),
    route({ method: "POST", path: "/auth/invitations/accept", summary: "Accept an invitation", access: "public", guarded: true, body: schema.accept, response: schema.done,
      handler: async ({ ctx, body }) => { await auth.acceptInvitation(ctx, body); return schema.OK; } }),
  ];
}
