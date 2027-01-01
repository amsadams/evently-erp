/** Private file storage. Callers only ever get short-lived links. */
export interface FileStorage {
  createUploadUrl(path: string): Promise<{ url: string; expiresInSeconds: number }>;
  createDownloadUrl(path: string, fileName: string): Promise<{ url: string; expiresInSeconds: number }>;
  /** Null when nothing was uploaded. */
  read(path: string): Promise<Buffer | null>;
  remove(path: string): Promise<void>;
}
