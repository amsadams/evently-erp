import { createClient } from "@supabase/supabase-js";
import { AppError } from "../../shared/errors.js";
import type { FileStorage } from "./storage.js";

const BUCKET = "documents"; // must be private
const DOWNLOAD_SECONDS = 300;
const unavailable = () => new AppError("UNAVAILABLE", "File storage is not available right now.");

/** NOT YET RUN AGAINST A REAL SUPABASE PROJECT. The second of the two files allowed to hold the secret key. */
export function createSupabaseStorage(o: { url: string; secretKey: string }): FileStorage {
  const bucket = createClient(o.url, o.secretKey, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from(BUCKET);
  return {
    async createUploadUrl(path) {
      const { data, error } = await bucket.createSignedUploadUrl(path);
      if (error) throw unavailable();
      return { url: data.signedUrl, expiresInSeconds: 7200 };
    },
    async createDownloadUrl(path, fileName) {
      const { data, error } = await bucket.createSignedUrl(path, DOWNLOAD_SECONDS, { download: fileName });
      if (error) throw unavailable();
      return { url: data.signedUrl, expiresInSeconds: DOWNLOAD_SECONDS };
    },
    async read(path) {
      const { data, error } = await bucket.download(path);
      if (error) {
        if ("status" in error && (error.status === 404 || error.status === 400)) return null;
        throw unavailable();
      }
      return Buffer.from(await data.arrayBuffer());
    },
    async remove(path) {
      const { error } = await bucket.remove([path]);
      if (error) throw unavailable();
    },
  };
}
