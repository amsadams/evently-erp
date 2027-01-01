import { Kysely, PostgresDialect, sql, type Transaction } from "kysely";
import pg from "pg";
import { fromDatabase } from "../shared/errors.js";
import type { DB } from "./types.js";

export type Tx = Transaction<DB>;
export interface Scope { tenantId?: string | null; userId?: string | null; tokenHash?: string | null }

// The one place where database values become JavaScript values.
const types = new pg.TypeOverrides();
types.setTypeParser(pg.types.builtins.INT8, (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error("bigint value is too large to handle exactly");
  return n;
});
types.setTypeParser(pg.types.builtins.DATE, (v) => v); // a business date has no time zone; keep the text

/** Needed for jsonb: the driver would send a plain array as a PostgreSQL array. */
export const json = (value: unknown) => sql<never>`${JSON.stringify(value)}::jsonb`;

const RETRYABLE = new Set(["40P01", "40001"]); // deadlock, serialization failure

/**
 * The only way to reach the database. Each transaction states its company and user, and row level
 * security hides everything else. With no company set, company tables look empty.
 */
export class Database {
  private readonly pool: pg.Pool;
  private readonly db: Kysely<DB>;

  constructor(connectionString: string, max = 10, onError: (error: Error) => void = () => {}) {
    this.pool = new pg.Pool({ connectionString, max, types, connectionTimeoutMillis: 10_000 });
    this.pool.on("error", onError);
    this.db = new Kysely<DB>({ dialect: new PostgresDialect({ pool: this.pool }) }).withSchema("erp");
  }

  /** `run` may run again after a deadlock, so it must do nothing outside the database. */
  async transaction<T>(scope: Scope, run: (tx: Tx) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.db.transaction().execute(async (tx) => {
          // "true" limits the settings to this transaction, so a pooled connection never keeps them.
          await sql`select set_config('app.tenant_id', ${scope.tenantId ?? ""}, true), set_config('app.user_id', ${scope.userId ?? ""}, true), set_config('app.token_hash', ${scope.tokenHash ?? ""}, true)`.execute(tx);
          return run(tx);
        });
      } catch (error) {
        if (attempt < 3 && RETRYABLE.has((error as { code?: string }).code ?? "")) continue;
        throw fromDatabase(error);
      }
    }
  }

  async ping(): Promise<void> { await this.pool.query("select 1"); }
  async close(): Promise<void> { await this.db.destroy(); }
}
