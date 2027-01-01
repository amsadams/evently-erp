import { createRemoteJWKSet } from "jose";
import { buildApp } from "./app.js";
import { loadConfig } from "./config/config.js";
import { Database } from "./database/database.js";
import { createSupabaseIdentity } from "./integrations/identity/supabase-identity.js";
import { createSupabaseStorage } from "./integrations/storage/supabase-storage.js";
import { createServices } from "./services.js";
import { createLogger } from "./shared/logger.js";
import { onShutdown } from "./shared/shutdown.js";

const { config, connections: c } = loadConfig(process.env);
const logger = createLogger(config.logLevel);
const lost = (err: Error) => logger.error({ err }, "idle database connection lost");
const db = new Database(c.databaseUrl, c.poolMax, lost), platformDb = new Database(c.platformUrl, 2, lost);

const services = createServices({
  config, db, platformDb, logger,
  identity: createSupabaseIdentity({ url: c.supabaseUrl, publishableKey: c.supabasePublishableKey, secretKey: c.supabaseSecretKey, resetUrl: `${config.publicAppUrl}/reset-password` }),
  storage: createSupabaseStorage({ url: c.supabaseUrl, secretKey: c.supabaseSecretKey }),
  keys: createRemoteJWKSet(new URL(`${config.jwtIssuer}/.well-known/jwks.json`)),
});
const server = buildApp(services).express.listen(config.port, () => logger.info({ port: config.port }, "API ready"));
onShutdown(logger, async () => {
  await new Promise((resolve) => server.close(resolve));
  await Promise.all([db.close(), platformDb.close()]);
});
