import { z } from "zod";

const text = z.string().trim().min(1);
const schema = z.object({
  APP_ENV: z.enum(["local", "staging", "production"]),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
  APP_ORIGINS: text.transform((v) => v.split(",").map((o) => o.trim())).pipe(z.array(z.url()).min(1)),
  PUBLIC_APP_URL: z.url(),
  COOKIE_DOMAIN: text.optional(),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  RATE_LIMIT_ENABLED: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  SHARE_TOKEN_PEPPER: z.string().min(32),
  JWT_ISSUER: z.url(),
  JWT_AUDIENCE: text.default("authenticated"),
  DATABASE_URL: text, DATABASE_PLATFORM_URL: text, DATABASE_WORKER_URL: text,
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  SUPABASE_URL: z.url(), SUPABASE_PUBLISHABLE_KEY: text, SUPABASE_SECRET_KEY: text,
}).superRefine((v, ctx) => {
  if (v.APP_ENV === "local") return;
  const fail = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (!v.RATE_LIMIT_ENABLED) fail("RATE_LIMIT_ENABLED", "may only be off locally");
  if (v.APP_ORIGINS.some((o) => !o.startsWith("https://"))) fail("APP_ORIGINS", "must use https");
});

export interface Config {
  appEnv: "local" | "staging" | "production";
  port: number; logLevel: string; appOrigins: string[]; publicAppUrl: string; cookieDomain: string | undefined;
  /** How many proxies stand in front. Wrong values let a client fake its IP address. */
  trustProxy: number;
  rateLimitEnabled: boolean; tokenPepper: string; jwtIssuer: string; jwtAudience: string;
}
export interface Connections { databaseUrl: string; platformUrl: string; workerUrl: string; poolMax: number; supabaseUrl: string; supabasePublishableKey: string; supabaseSecretKey: string }

/** Stops start-up and names each bad variable, without printing its value. */
export function loadConfig(env: NodeJS.ProcessEnv): { config: Config; connections: Connections } {
  const r = schema.safeParse(env);
  if (!r.success) throw new Error(`Configuration problem:\n${r.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n")}`);
  const v = r.data;
  return {
    config: {
      appEnv: v.APP_ENV, port: v.PORT, logLevel: v.LOG_LEVEL, appOrigins: v.APP_ORIGINS, publicAppUrl: v.PUBLIC_APP_URL.replace(/\/$/, ""), cookieDomain: v.COOKIE_DOMAIN,
      trustProxy: v.TRUST_PROXY, rateLimitEnabled: v.RATE_LIMIT_ENABLED, tokenPepper: v.SHARE_TOKEN_PEPPER, jwtIssuer: v.JWT_ISSUER, jwtAudience: v.JWT_AUDIENCE,
    },
    connections: {
      databaseUrl: v.DATABASE_URL, platformUrl: v.DATABASE_PLATFORM_URL, workerUrl: v.DATABASE_WORKER_URL, poolMax: v.DATABASE_POOL_MAX,
      supabaseUrl: v.SUPABASE_URL, supabasePublishableKey: v.SUPABASE_PUBLISHABLE_KEY, supabaseSecretKey: v.SUPABASE_SECRET_KEY,
    },
  };
}
