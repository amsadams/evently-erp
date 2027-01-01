import { randomUUID } from "node:crypto";
import type { Database, Tx } from "../../database/database.js";
import type { FileStorage } from "../../integrations/storage/storage.js";
import { audit } from "../../shared/audit.js";
import type { Ctx, TenantCtx } from "../../shared/context.js";
import { AppError, notFound } from "../../shared/errors.js";
import { sniffType, type FileType } from "../../shared/file-types.js";
import { raise } from "../../shared/outbox.js";
import type { Permission } from "../../shared/permissions.js";
import type { CompanyService } from "../company/company.service.js";
import * as repo from "./files.repository.js";

interface Owner { view: Permission; edit: Permission; exists: (tx: Tx, ctx: Ctx, id: string) => Promise<boolean> }
/** What a file can be attached to. Access to a file is always access to its owner. Later modules add their records. */
const OWNERS = {
  company: { view: "settings.view", edit: "settings.manage_settings", exists: (_tx, ctx, id) => Promise.resolve(id === ctx.tenantId) },
} satisfies Record<string, Owner>;
export type FileOwner = keyof typeof OWNERS;
export const FILE_OWNERS = Object.keys(OWNERS) as FileOwner[];
const ownerOf = (type: string): Owner => OWNERS[type as FileOwner];

export type FileService = ReturnType<typeof createFileService>;

export function createFileService({ db, storage, company }: { db: Database; storage: FileStorage; company: CompanyService }) {
  const need = (ctx: TenantCtx, p: Permission) => { if (!ctx.permissions.has(p)) throw new AppError("FORBIDDEN", "You don't have permission to do this."); };
  const find = async (tx: Tx, ctx: TenantCtx, id: string, use: "view" | "edit") => { const f = await repo.get(tx, ctx.tenantId, id); if (!f) throw notFound("File"); need(ctx, ownerOf(f.owner_type)[use]); return f; };

  return {
    async begin(ctx: TenantCtx, input: { ownerType: FileOwner; ownerId: string; name: string; contentType: FileType; sizeBytes: number }) {
      const owner = ownerOf(input.ownerType), id = randomUUID();
      need(ctx, owner.edit);
      const path = `tenant/${ctx.tenantId}/${input.ownerType}/${id}`; // generated here; the user's file name is never part of it
      await db.transaction(ctx, async (tx) => {
        if (!(await owner.exists(tx, ctx, input.ownerId))) throw notFound();
        await company.requireStorage(tx, ctx.tenantId, input.sizeBytes);
        await repo.insert(tx, { id, tenant_id: ctx.tenantId, owner_type: input.ownerType, owner_id: input.ownerId, name: input.name, content_type: input.contentType, size_bytes: input.sizeBytes, storage_path: path, created_by: ctx.userId });
        await audit(tx, ctx, { action: "file.added", entityType: "file", entityId: id, after: input });
      });
      return { id, status: "pending", upload: await storage.createUploadUrl(path) };
    },
    complete: (ctx: TenantCtx, id: string) => db.transaction(ctx, async (tx) => {
      const file = await find(tx, ctx, id, "edit");
      if (await repo.move(tx, ctx.tenantId, id, "pending", "checking")) { await raise(tx, ctx, "file.uploaded", { fileId: id }); return { id, status: "checking" }; }
      return { id, status: file.status };
    }),
    async downloadUrl(ctx: TenantCtx, id: string) {
      const file = await db.transaction(ctx, (tx) => find(tx, ctx, id, "view"));
      if (file.status !== "ready") throw new AppError("INVALID_TRANSITION", file.status === "rejected" ? "This file was refused, so it can't be opened." : "This file is still being checked.");
      return storage.createDownloadUrl(file.storage_path, file.name);
    },
  };
}

/** Runs in the worker. A file can't be opened until its real content matches what was promised. */
export async function checkUploadedFile({ db, storage }: { db: Database; storage: FileStorage }, ctx: Ctx, fileId: string): Promise<void> {
  const file = await db.transaction(ctx, (tx) => repo.get(tx, ctx.tenantId, fileId));
  if (file?.status !== "checking") return;
  const bytes = await storage.read(file.storage_path);
  const problem = !bytes ? "Nothing was uploaded" : bytes.length !== file.size_bytes ? "The size doesn't match" : sniffType(bytes) !== file.content_type ? "The content doesn't match the file type" : null;
  await db.transaction(ctx, async (tx) => {
    if (!(await repo.move(tx, ctx.tenantId, fileId, "checking", problem ? "rejected" : "ready", problem))) return;
    if (problem) await audit(tx, ctx, { action: "file.rejected", entityType: "file", entityId: fileId, reason: problem });
  });
  if (problem && bytes) await storage.remove(file.storage_path);
}
