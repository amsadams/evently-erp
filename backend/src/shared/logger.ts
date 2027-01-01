import { pino, type Logger } from "pino";

export type { Logger };
/** One JSON line per entry. Request bodies, headers and cookies are never passed in. */
export const createLogger = (level: string): Logger =>
  pino({ level, base: undefined, redact: { paths: ["*.password", "*.token", "*.accessToken", "*.refreshToken", "*.authorization", "*.cookie"], censor: "[hidden]" } });
