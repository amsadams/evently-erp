import { sql } from "kysely";
import type { Database } from "../database/database.js";
import type { Ctx } from "../shared/context.js";

export interface OutboxEvent { id: string; type: string; payload: Record<string, unknown>; attempt: number; ctx: Ctx }
export type Handlers = Record<string, (event: OutboxEvent) => Promise<void>>;
interface Options { maxAttempts?: number; batch?: number; holdSeconds?: number; onError?: (event: OutboxEvent, error: unknown, gaveUp: boolean) => void }

/**
 * Delivers each event at least once. A claimed event is hidden for `holdSeconds`; if this process dies,
 * it becomes due again. Handlers can therefore run twice and must be safe to repeat.
 */
export class OutboxWorker {
  constructor(private readonly db: Database, private readonly handlers: Handlers, private readonly options: Options = {}) {}

  /** Handles one batch and returns how many events it took. */
  async runOnce(): Promise<number> {
    const types = Object.keys(this.handlers);
    if (types.length === 0) return 0;
    const { batch = 20, holdSeconds = 300 } = this.options;
    // "skip locked" lets several workers run side by side without taking the same event.
    const claimed = await this.db.transaction({}, (tx) => tx.updateTable("outbox_events")
      .set((eb) => ({ attempts: eb("attempts", "+", 1), available_at: sql<Date>`now() + make_interval(secs => ${holdSeconds})` }))
      .where("id", "in", (q) => q.selectFrom("outbox_events").select("id").where("processed_at", "is", null).where("failed_at", "is", null)
        .where("available_at", "<=", sql<Date>`now()`).where("type", "in", types).orderBy("available_at").limit(batch).forUpdate().skipLocked())
      .returning(["id", "tenant_id", "type", "payload", "attempts", "correlation_id"]).execute());
    await Promise.all(claimed.map((row) => this.handle({
      id: row.id, type: row.type, payload: row.payload as Record<string, unknown>, attempt: row.attempts,
      ctx: { tenantId: row.tenant_id, userId: null, ip: null, correlationId: row.correlation_id },
    })));
    return claimed.length;
  }

  private async handle(event: OutboxEvent): Promise<void> {
    try {
      await this.handlers[event.type]!(event);
      await this.update(event, { processed_at: new Date(), last_error: null });
    } catch (error) {
      const gaveUp = event.attempt >= (this.options.maxAttempts ?? 10);
      const wait = Math.min(3600, 10 * 2 ** event.attempt); // seconds: 20, 40, 80 … one hour
      await this.update(event, {
        last_error: (error instanceof Error ? error.message : String(error)).slice(0, 500),
        ...(gaveUp ? { failed_at: new Date() } : { available_at: new Date(Date.now() + wait * 1000) }),
      });
      this.options.onError?.(event, error, gaveUp);
    }
  }

  private async update(event: OutboxEvent, set: { processed_at?: Date; failed_at?: Date; available_at?: Date; last_error: string | null }) {
    await this.db.transaction(event.ctx, (tx) => tx.updateTable("outbox_events").set(set).where("id", "=", event.id).execute());
  }
}
