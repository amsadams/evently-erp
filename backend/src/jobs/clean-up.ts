import { sql } from "kysely";
import type { Database } from "../database/database.js";

/** Removes rows that no longer mean anything. Business records are never cleaned up. */
export async function cleanUp(db: Database): Promise<void> {
  await db.transaction({}, async (tx) => {
    await tx.deleteFrom("idempotency_keys").where("created_at", "<", sql<Date>`now() - interval '24 hours'`).execute();
    await tx.deleteFrom("login_attempts").where("last_failed_at", "<", sql<Date>`now() - interval '1 day'`).execute();
  });
}
