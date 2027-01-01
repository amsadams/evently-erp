import { z } from "zod";
import { route } from "../../http/route.js";
import { ALLOWED_TYPES, MAX_FILE_BYTES, type FileType } from "../../shared/file-types.js";
import { FILE_OWNERS, type FileOwner, type FileService } from "./files.service.js";

const id = z.object({ id: z.uuid() });
const begin = z.strictObject({
  ownerType: z.enum(FILE_OWNERS as [FileOwner]), ownerId: z.uuid(),
  name: z.string().trim().min(1).max(200).refine((v) => !/[\\/:*?"<>|]/.test(v) && [...v].every((c) => c.charCodeAt(0) >= 32), "Remove special characters from the file name."),
  contentType: z.enum(Object.keys(ALLOWED_TYPES) as [FileType]), sizeBytes: z.int().min(1).max(MAX_FILE_BYTES, "Files can be up to 10 MB."),
}).refine((f) => ALLOWED_TYPES[f.contentType].some((ext) => f.name.toLowerCase().endsWith(ext)), { path: ["name"], message: "The file name doesn't match its type." });
const link = z.object({ url: z.string(), expiresInSeconds: z.int() });
const state = z.object({ id: z.uuid(), status: z.string() });

/** Open to any member here, because the permission needed depends on what the file belongs to. */
export function fileRoutes({ files }: { files: FileService }) {
  return [
    route({ method: "POST", path: "/files", summary: "Get a link to upload a file", access: "member", status: 201, body: begin, response: state.extend({ upload: link }), handler: ({ ctx, body }) => files.begin(ctx, body) }),
    route({ method: "POST", path: "/files/:id/complete", summary: "Say the upload is finished, so it can be checked", access: "member", params: id, response: state, handler: ({ ctx, params }) => files.complete(ctx, params.id) }),
    route({ method: "GET", path: "/files/:id/url", summary: "Get a short-lived download link", access: "member", params: id, response: link, handler: ({ ctx, params }) => files.downloadUrl(ctx, params.id) }),
  ];
}
