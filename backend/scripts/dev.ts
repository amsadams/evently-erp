/**
 * The whole backend on this computer, with nothing else to install: a real PostgreSQL from npm, and
 * local stand-ins for Supabase Auth, file storage and email. Data stays in .local between runs.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { buildApp } from "../src/app.js";
import type { Config } from "../src/config/config.js";
import { Database } from "../src/database/database.js";
import { createHandlers } from "../src/jobs/handlers.js";
import { runWorker } from "../src/jobs/run-worker.js";
import { createServices } from "../src/services.js";
import { createLogger } from "../src/shared/logger.js";
import { MODULE_KEYS } from "../src/shared/modules.js";
import { onShutdown } from "../src/shared/shutdown.js";
import { invitationToken } from "../src/shared/tokens.js";
import { LocalIdentity, LOCAL_ISSUER } from "./lib/local-identity.js";
import { MemoryStorage } from "./lib/memory-storage.js";
import { createDatabase, startPostgres } from "./lib/postgres.js";

const seed = JSON.parse(readFileSync(new URL("dev-seed.json", import.meta.url), "utf8")) as { password: string; companies: { name: string; slug: string; owner: { email: string; fullName: string } }[] };
const port = Number(process.env.PORT ?? 4000), logger = createLogger("info");
const config: Config = {
  appEnv: "local", port, logLevel: "info", appOrigins: ["http://localhost:3000"], publicAppUrl: "http://localhost:3000", cookieDomain: undefined, trustProxy: 0,
  rateLimitEnabled: true, tokenPepper: "local-development-pepper-not-a-secret", jwtIssuer: LOCAL_ISSUER, jwtAudience: "authenticated",
};
mkdirSync(".local/mail", { recursive: true });
const server = await startPostgres("pg-dev");
const urls = await createDatabase(server.superuserUrl, server.port, "evently_dev", { keep: true });
const db = new Database(urls.api), platformDb = new Database(urls.platform, 2), workerDb = new Database(urls.worker, 4);
const identity = await LocalIdentity.create(".local/accounts.json"), storage = new MemoryStorage();
const services = createServices({ config, db, platformDb, identity, storage, keys: identity.keys, logger });

const actor = { userId: null, ip: null, correlationId: "seed" };
if (!(await platformDb.transaction({}, (tx) => tx.selectFrom("tenants").select("id").limit(1).executeTakeFirst()))) {
  const plan = await services.platform.createPlan(actor, { code: "local", name: "Local", maxUsers: null, maxStorageBytes: null, modules: [...MODULE_KEYS] });
  for (const c of seed.companies) {
    const made = await services.platform.createTenant(actor, { ...c, planId: plan.id, trialDays: null, modules: [] });
    await services.auth.acceptInvitation({ ip: null, userAgent: null, correlationId: "seed" }, { token: invitationToken(config.tokenPepper, made.invitationId), password: seed.password });
  }
  logger.info("Created two demo companies. Sign-ins are in scripts/dev-seed.json");
}

const stopWorker = runWorker(workerDb, createHandlers({ config, db: workerDb, storage, email: { send: (m) => {
  const file = `.local/mail/${Date.now()}.txt`;
  writeFileSync(file, `To: ${m.to}\nSubject: ${m.subject}\n\n${m.text}\n`);
  logger.info({ file }, "email saved instead of sent");
  return Promise.resolve();
} } }), logger);
const http = buildApp(services).express.listen(port, () => logger.info(`API on http://localhost:${port}/api/v1, contract at /api/v1/openapi.json`));
onShutdown(logger, async () => {
  await new Promise((resolve) => { http.close(resolve); http.closeAllConnections(); });
  await stopWorker();
  await Promise.all([db.close(), platformDb.close(), workerDb.close()]);
  await server.stop();
});
