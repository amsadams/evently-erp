import { loadConfig } from "./config/config.js";
import { Database } from "./database/database.js";
import { emailNotConfigured } from "./integrations/email/email.js";
import { createSupabaseStorage } from "./integrations/storage/supabase-storage.js";
import { createHandlers } from "./jobs/handlers.js";
import { runWorker } from "./jobs/run-worker.js";
import { createLogger } from "./shared/logger.js";
import { onShutdown } from "./shared/shutdown.js";

const { config, connections: c } = loadConfig(process.env);
const logger = createLogger(config.logLevel);
const db = new Database(c.workerUrl, c.poolMax, (err) => logger.error({ err }, "idle database connection lost"));
const storage = createSupabaseStorage({ url: c.supabaseUrl, secretKey: c.supabaseSecretKey });
logger.warn("No email provider is configured, so invitations stay in the outbox"); // remove once a provider is added

const stop = runWorker(db, createHandlers({ config, db, storage, email: emailNotConfigured }), logger);
logger.info("worker ready");
onShutdown(logger, async () => { await stop(); await db.close(); });
