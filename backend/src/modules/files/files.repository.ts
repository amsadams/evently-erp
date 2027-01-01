import type { Tx } from "../../database/database.js";

export const insert = (tx: Tx, v: { id: string; tenant_id: string; owner_type: string; owner_id: string; name: string; content_type: string; size_bytes: number; storage_path: string; created_by: string }) => tx.insertInto("files").values(v).execute();
export const get = (tx: Tx, tenantId: string, id: string) => tx.selectFrom("files").selectAll().where("tenant_id", "=", tenantId).where("id", "=", id).executeTakeFirst();
/** Moves a file on only from the expected state, so a repeat changes nothing. */
export const move = (tx: Tx, tenantId: string, id: string, from: string, to: string, reason: string | null = null) =>
  tx.updateTable("files").set({ status: to, reject_reason: reason }).where("tenant_id", "=", tenantId).where("id", "=", id).where("status", "=", from).returning("id").executeTakeFirst();
