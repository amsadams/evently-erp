/** Codes are part of the API contract (docs/API_DOCUMENTATION.md) and never change meaning. */
export const ERROR_STATUS = {
  BAD_REQUEST: 400, IDEMPOTENCY_KEY_REQUIRED: 400, TENANT_REQUIRED: 400, VERSION_REQUIRED: 400,
  UNAUTHENTICATED: 401, INVALID_CREDENTIALS: 401, INVALID_SIGNATURE: 401,
  FORBIDDEN: 403, MODULE_DISABLED: 403, SELF_APPROVAL: 403, SUBSCRIPTION_INACTIVE: 403, PLAN_LIMIT_REACHED: 403, SECOND_FACTOR_REQUIRED: 403,
  NOT_FOUND: 404,
  VERSION_CONFLICT: 409, INVALID_TRANSITION: 409, INSUFFICIENT_STOCK: 409, DUPLICATE: 409, IN_USE: 409, IDEMPOTENCY_MISMATCH: 409, DEPENDENCY_MISSING: 409,
  TOO_LARGE: 413, UNSUPPORTED_TYPE: 415,
  VALIDATION_FAILED: 422, PERIOD_LOCKED: 422, MAPPING_MISSING: 422, ALLOCATION_EXCEEDED: 422, CREDIT_LIMIT: 422, SERIES_FULL: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500, UNAVAILABLE: 503,
} as const;
export type ErrorCode = keyof typeof ERROR_STATUS;
export interface ErrorDetail { path?: string; message: string; meta?: Record<string, string> }

/** An expected refusal. The message is shown to users, so it never names tables, SQL or other companies. */
export class AppError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode, message: string, readonly details?: ErrorDetail[], readonly retryAfterSeconds?: number) {
    super(message);
    this.name = "AppError";
    this.status = ERROR_STATUS[code];
  }
}

export const notFound = (what = "Record") => new AppError("NOT_FOUND", `${what} not found.`);
export const invalid = (path: string, message: string) => new AppError("VALIDATION_FAILED", message, [{ path, message }]);

/** Database refusals that mean something to a user. Anything else stays an unexpected error and is logged. */
export function fromDatabase(error: unknown): unknown {
  switch ((error as { code?: string } | null)?.code) {
    case "23505": return new AppError("DUPLICATE", "A record with these details already exists.");
    case "23503": return new AppError("IN_USE", "This is linked to another record, so the change can't be made.");
    case "EV003": return new AppError("PERIOD_LOCKED", "This accounting period is locked.");
    default: return error;
  }
}
