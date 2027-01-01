/** SVG and HTML are left out on purpose: a browser can run scripts inside them. */
export const ALLOWED_TYPES = {
  "application/pdf": [".pdf"], "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"], "text/csv": [".csv"],
} as const;
export type FileType = keyof typeof ALLOWED_TYPES;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** The real type, from the content. Null when it is none of the allowed ones. */
export function sniffType(bytes: Buffer): FileType | null {
  const starts = (...b: number[]) => b.every((x, i) => bytes[i] === x);
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (starts(0x50, 0x4b, 0x03, 0x04)) return bytes.includes("xl/workbook.xml") ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : null;
  return looksLikeCsv(bytes) ? "text/csv" : null;
}
function looksLikeCsv(bytes: Buffer): boolean {
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return false; }
  return text.trim() !== "" && !text.includes("\0") && !/<\s*(!doctype|html|head|body|script|svg|iframe|\?xml)/i.test(text);
}
