import { z } from "zod";

/**
 * Share links carry a signed-by-token snapshot in the URL fragment (#d=…), so they open on any device without
 * a backend, and the fragment is never sent to the server or logged. Client responses travel back the same way
 * (#r=…) and are only applied if the token matches a link issued from this workspace.
 * Production: replace with server-issued, signed tokens (GET /api/public/quotes/:token, POST …/response).
 */
const MAX_LEN = 60_000;
export const MAX_LINK_LENGTH = MAX_LEN;
/** A tiny link must not be able to unpack into gigabytes. */
const MAX_UNPACKED = 2_000_000;

const b64url = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64url = (str: string) => {
  const s = str.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const chunks: Uint8Array[] = []; let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_UNPACKED) { await reader.cancel(); throw new Error("This link is too large to open."); }
    chunks.push(value);
  }
  const out = new Uint8Array(size); let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export async function encodePayload(obj: unknown): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream !== "undefined") return "z" + b64url(await pipe(raw, new CompressionStream("deflate-raw")));
  return "j" + b64url(raw);
}

export async function decodePayload(str: string): Promise<unknown> {
  if (!str || str.length > MAX_LEN) throw new Error("Link is empty or too long.");
  const kind = str[0], body = unb64url(str.slice(1));
  let bytes: Uint8Array = body;
  if (kind === "z") {
    if (typeof DecompressionStream === "undefined") throw new Error("This browser can't open compressed links. Try a current Chrome, Edge, Safari or Firefox.");
    bytes = await inflate(body);
  } else if (kind !== "j") throw new Error("Unrecognised link format.");
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function hashParam(name: string): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.hash.slice(1)).get(name) ?? "";
}

export const appOrigin = (configured?: string) => (configured?.trim() ? configured.trim().replace(/\/+$/, "") : typeof window !== "undefined" ? window.location.origin : "");

/* ---------------- schemas (everything decoded from a URL is untrusted) ---------------- */
const str = (max: number) => z.string().max(max);
export const quoteShareSchema = z.object({
  t: z.literal("quote"), v: z.literal(1), token: str(64), quoteId: str(64), version: z.number().int().min(1).max(999), ref: str(40), title: str(200),
  company: z.object({ name: str(120), legalName: str(160), phone: str(40), email: str(120), address: str(300), accent: str(9) }),
  client: str(160), event: z.object({ title: str(200), dates: str(80), venue: str(200) }), validUntil: str(20), expiresAt: str(40), taxMode: z.enum(["exclusive", "inclusive", "none"]),
  lines: z.array(z.object({ id: str(64), group: str(80), name: str(300), description: str(500), qty: z.number(), unit: str(30), rate: z.number(), discountPct: z.number(), taxRate: z.number(), net: z.number() })).max(300),
  charges: z.array(z.object({ label: str(200), net: z.number() })).max(50),
  totals: z.object({ taxable: z.number(), tax: z.number(), grand: z.number(), advance: z.number(), advancePct: z.number(), breakdown: z.array(z.object({ rate: z.number(), tax: z.number() })).max(10) }),
  terms: str(5000), paymentTerms: str(2000), notes: str(2000),
});
export type QuoteSharePayload = z.infer<typeof quoteShareSchema>;

export const quoteResponseSchema = z.object({
  t: z.literal("quote-response"), v: z.literal(1), token: str(64), quoteId: str(64), version: z.number().int(), ref: str(40),
  decision: z.enum(["Accepted", "Rejected", "Changes requested"]), name: z.string().min(2).max(80), remarks: str(2000),
  lineRemarks: z.array(z.object({ lineId: str(64), remark: str(500) })).max(200), at: str(40),
});
export type QuoteResponsePayload = z.infer<typeof quoteResponseSchema>;

/* ---- rental store ---- */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const storeShareSchema = z.object({
  t: z.literal("store"), v: z.literal(1), token: str(64), asOf: str(40),
  company: z.object({ name: str(120), phone: str(40), email: str(120) }),
  store: z.object({ title: str(80), tagline: str(200), accent: str(9), terms: str(1000), minNoticeDays: z.number().int().min(0).max(60), maxDays: z.number().int().min(1).max(365), showPrices: z.boolean(), showAvailability: z.boolean() }),
  items: z.array(z.object({
    id: str(64), name: str(120), category: str(60), unit: str(20), description: str(400), rate: z.number().int().min(0).optional(), image: z.string().max(200_000).regex(/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/).optional(),
    /** Present only when the store shows availability. */
    stock: z.number().int().min(0).optional(), busy: z.array(z.object({ from: day, to: day, qty: z.number().int().min(0) })).max(200).optional(),
  })).max(300),
});
export type StoreSharePayload = z.infer<typeof storeShareSchema>;
export type StoreItem = StoreSharePayload["items"][number];

export const storeBookingSchema = z.object({
  t: z.literal("store-booking"), v: z.literal(1), token: z.string().min(8).max(64), requestId: z.string().min(8).max(64),
  lines: z.array(z.object({ itemId: str(64), qty: z.number().int().min(1).max(100_000) })).min(1).max(100), from: day, to: day,
  company: z.string().trim().min(2, "Enter your company name").max(120), contactName: str(80),
  phone: z.string().trim().regex(/^\+?[\d\s()-]{8,20}$/, "Enter a valid phone number"), email: z.string().trim().max(120).refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email address"),
  deliveryAddress: str(300), note: str(1000), at: str(40),
});
export type StoreBookingPayload = z.infer<typeof storeBookingSchema>;

export const feedbackShareSchema = z.object({
  t: z.literal("feedback"), v: z.literal(1), token: str(64), eventId: str(64), eventTitle: str(200), dates: str(80), venue: str(200), client: str(160),
  company: z.object({ name: str(120), accent: str(9), phone: str(40).optional() }), expiresAt: str(40), aspects: z.array(str(30)).max(8),
});
export type FeedbackSharePayload = z.infer<typeof feedbackShareSchema>;

export const feedbackResponseSchema = z.object({
  t: z.literal("feedback-response"), v: z.literal(1), token: str(64), eventId: str(64), eventTitle: str(200), name: z.string().min(2).max(80),
  overall: z.number().int().min(1).max(5), ratings: z.record(z.string().max(30), z.number().int().min(1).max(5)), nps: z.number().int().min(0).max(10),
  liked: str(2000), improve: str(2000), testimonial: str(1000), allowPublish: z.boolean(), at: str(40),
});
export type FeedbackResponsePayload = z.infer<typeof feedbackResponseSchema>;
