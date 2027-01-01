import type { Logger } from "./logger.js";

/** Finishes current work when the host stops the process, but never hangs for more than 20 seconds. */
export function onShutdown(logger: Logger, close: () => Promise<void>): void {
  let closing = false;
  const stop = (signal: string) => {
    if (closing) return;
    closing = true;
    logger.info({ signal }, "stopping");
    setTimeout(() => process.exit(1), 20_000).unref();
    close().then(() => process.exit(0), (err: unknown) => { logger.error({ err }, "stop failed"); process.exit(1); });
  };
  process.once("SIGTERM", () => stop("SIGTERM"));
  process.once("SIGINT", () => stop("SIGINT"));
}
