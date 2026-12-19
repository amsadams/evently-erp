/**
 * Password hashing for the demo (PBKDF2-SHA256 via WebCrypto). In production the same parameters belong on the
 * server; the browser must never be the authority for credentials.
 */
const enc = new TextEncoder();

export const toHex = (buf: ArrayBuffer | Uint8Array) => Array.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
export const fromHex = (hex: string) => new Uint8Array((hex.match(/.{2}/g) ?? []).map((h) => parseInt(h, 16)));

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) throw new Error("Secure context required: open the app over HTTPS or localhost.");
  return c.subtle;
}

export async function pbkdf2(password: string, saltHex: string, iterations = 120000): Promise<string> {
  const key = await subtle().importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromHex(saltHex) as BufferSource, iterations }, key, 256);
  return toHex(bits);
}

export function randomHex(bytes = 16): string {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return toHex(a);
}

/** Constant-time string comparison (avoids leaking how many leading characters matched). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function passwordProblems(pw: string, minLength: number): string[] {
  const out: string[] = [];
  if (pw.length < minLength) out.push(`at least ${minLength} characters`);
  if (!/[A-Z]/.test(pw)) out.push("an uppercase letter");
  if (!/[a-z]/.test(pw)) out.push("a lowercase letter");
  if (!/\d/.test(pw)) out.push("a number");
  if (!/[^A-Za-z0-9]/.test(pw)) out.push("a symbol");
  return out;
}

/** Readable temporary password, e.g. "Tmp-4f9c-Kp7!" */
export function temporaryPassword(): string {
  const h = randomHex(4);
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const L = letters[parseInt(h.slice(0, 2), 16) % letters.length];
  return `Tmp-${h.slice(2, 6)}-${L}${parseInt(h.slice(6, 8), 16) % 10}k!`;
}
