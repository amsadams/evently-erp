import { z } from "zod";

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
/** Length matters more than symbols. 72 bytes is where bcrypt, which Supabase uses, stops reading. */
export const newPassword = z.string().min(10, "Use at least 10 characters.").refine((v) => Buffer.byteLength(v) <= 72, "Use at most 72 characters.");
const password = z.string().min(1).max(200);

export const login = z.strictObject({ email, password, remember: z.boolean().default(false) });
export const tokens = z.object({ accessToken: z.string(), expiresIn: z.int() });
export const forgot = z.strictObject({ email });
export const reset = z.strictObject({ token: z.string().min(1).max(500), newPassword });
export const change = z.strictObject({ currentPassword: password, newPassword });
export const accept = z.strictObject({ token: z.string().min(1).max(500), password: newPassword });
export const done = z.object({ ok: z.literal(true) });
export const OK = { ok: true } as const;
