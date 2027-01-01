import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const LOCK = 723_001; // any fixed number; stops two deployments migrating at once

export const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../../supabase/migrations");

/** Applies new migrations in order, each in its own transaction. Editing one that has run is an error. */
export async function migrate(connectionString: string, log: (line: string) => void = () => {}): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK]);
    await client.query(`create schema if not exists migrations;
      create table if not exists migrations.applied (name text primary key, checksum text not null, applied_at timestamptz not null default now())`);
    const done = new Map((await client.query<{ name: string; checksum: string }>("select name, checksum from migrations.applied")).rows.map((r) => [r.name, r.checksum]));
    for (const name of (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort()) {
      // Line endings differ between Windows and Linux checkouts, so they don't count as a change.
      const sql = (await readFile(path.join(MIGRATIONS_DIR, name), "utf8")).replaceAll("\r\n", "\n");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const earlier = done.get(name);
      if (earlier === checksum) continue;
      if (earlier) throw new Error(`Migration ${name} was changed after it was applied. Add a new migration instead.`);
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("insert into migrations.applied (name, checksum) values ($1, $2)", [name, checksum]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw new Error(`Migration ${name} failed: ${(error as Error).message}`, { cause: error });
      }
      log(`applied ${name}`);
    }
  } finally {
    await client.end();
  }
}

/** Sets each login role's password to the one in its connection string, so no password is kept in a migration. */
export async function setRolePasswords(adminUrl: string, roleUrls: string[]): Promise<void> {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    for (const value of roleUrls) {
      const url = new URL(value);
      const role = decodeURIComponent(url.username).split(".")[0] ?? ""; // Supabase's pooler uses "role.project"
      if (!["erp_api", "erp_platform", "erp_worker"].includes(role)) throw new Error(`Unexpected database role "${role}"`);
      const { rows } = await client.query<{ sql: string }>("select format('alter role %I password %L', $1::text, $2::text) as sql", [role, decodeURIComponent(url.password)]);
      await client.query(rows[0]!.sql);
    }
  } finally {
    await client.end();
  }
}
