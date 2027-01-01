import type { Database } from "../database/database.js";
import type { Logger } from "../shared/logger.js";
import { cleanUp } from "./clean-up.js";
import { OutboxWorker, type Handlers } from "./outbox-worker.js";

const IDLE_MS = 1000, CLEAN_EVERY_MS = 3_600_000;

/** Keeps delivering until the returned function is called, which waits for the current batch. */
export function runWorker(db: Database, handlers: Handlers, logger: Logger): () => Promise<void> {
  const worker = new OutboxWorker(db, handlers, {
    onError: (event, err, gaveUp) => logger[gaveUp ? "error" : "warn"]({ err, eventId: event.id, type: event.type, attempt: event.attempt, tenantId: event.ctx.tenantId }, gaveUp ? "event failed for good" : "event will be retried"),
  });
  let stopping = false, cleanedAt = 0, wake = () => {};
  const loop = async () => {
    while (!stopping) {
      let handled = 0;
      try {
        handled = await worker.runOnce();
        if (Date.now() - cleanedAt > CLEAN_EVERY_MS) { cleanedAt = Date.now(); await cleanUp(db); }
      } catch (err) { logger.error({ err }, "worker round failed"); } // for example the database restarting; try again
      if (handled === 0 && !stopping) await new Promise<void>((resolve) => { const t = setTimeout(resolve, IDLE_MS); wake = () => { clearTimeout(t); resolve(); }; });
    }
  };
  const running = loop();
  return async () => { stopping = true; wake(); await running; };
}
