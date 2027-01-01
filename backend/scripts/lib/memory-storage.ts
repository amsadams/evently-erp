import type { FileStorage } from "../../src/integrations/storage/storage.js";

/** Stands in for Supabase Storage in tests and local development. */
export class MemoryStorage implements FileStorage {
  readonly objects = new Map<string, Buffer>();
  createUploadUrl(path: string) { return Promise.resolve({ url: `memory://upload/${path}`, expiresInSeconds: 7200 }); }
  createDownloadUrl(path: string) { return Promise.resolve({ url: `memory://download/${path}`, expiresInSeconds: 300 }); }
  read(path: string) { return Promise.resolve(this.objects.get(path) ?? null); }
  remove(path: string) { this.objects.delete(path); return Promise.resolve(); }
}
