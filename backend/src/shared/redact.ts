const HIDE = /password|secret|token|authorization|cookie|api_?key|otp/i;
const MASK = /^(pan|aadhaar|account_?(number|no)|ifsc)$/i;

/** Removes secrets and masks identity and bank numbers before anything is logged or audited. */
export function redact(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(redact);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, v]) => {
    if (HIDE.test(key)) return [key, "[hidden]"];
    if (MASK.test(key) && typeof v === "string") return [key, `••••${v.slice(-4)}`];
    return [key, redact(v)];
  }));
}
