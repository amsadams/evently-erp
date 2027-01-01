import { existsSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";
import { migrate, setRolePasswords } from "../../src/database/migrate.js";

export interface DatabaseUrls { owner: string; api: string; platform: string; worker: string }

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = createServer().once("error", reject).listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

async function start(dir: string) {
  const port = await freePort();
  const server = new EmbeddedPostgres({
    databaseDir: dir, user: "postgres", password: "local-only", port, persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog: () => {}, onError: () => {},
  });
  if (!existsSync(path.join(dir, "PG_VERSION"))) await server.initialise();
  await server.start();
  return { server, port };
}

/** A real PostgreSQL 17 from npm, kept in .local between runs because creating it is the slow part. */
export async function startPostgres(name: string) {
  const dir = path.resolve(import.meta.dirname, "../../.local", name);
  // The folder is busy when another run is still using it; that run keeps it and this one gets its own.
  const { server, port } = await start(dir).catch(() => start(`${dir}-${process.pid}`));
  return { superuserUrl: `postgres://postgres:local-only@127.0.0.1:${port}/postgres`, port, stop: () => server.stop() };
}

/**
 * Creates a database the way Supabase gives us one: migrations run as a role that can create roles and
 * bypass RLS but is not a superuser, and Supabase's public roles exist.
 */
export async function createDatabase(superuserUrl: string, port: number, database: string, options: { keep?: boolean } = {}): Promise<DatabaseUrls> {
  const admin = new pg.Client({ connectionString: superuserUrl });
  await admin.connect();
  try {
    await admin.query(`do $$ begin
      if not exists (select from pg_roles where rolname = 'migrator') then create role migrator login createrole bypassrls password 'local-only'; end if;
      if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    end $$`);
    const { rowCount } = await admin.query("select from pg_database where datname = $1", [database]);
    if (!rowCount || !options.keep) await admin.query(`create database ${pg.escapeIdentifier(database)} owner migrator`);
  } finally {
    await admin.end();
  }
  const url = (role: string) => `postgres://${role}:local-only@127.0.0.1:${port}/${database}`;
  const urls = { owner: url("migrator"), api: url("erp_api"), platform: url("erp_platform"), worker: url("erp_worker") };
  await migrate(urls.owner);
  await setRolePasswords(urls.owner, [urls.api, urls.platform, urls.worker]);
  return urls;
}

/** A migrated copy in a fraction of a second, so each test file has a database to itself. */
export async function copyDatabase(superuserUrl: string, from: DatabaseUrls, name: string): Promise<DatabaseUrls> {
  const admin = new pg.Client({ connectionString: superuserUrl });
  await admin.connect();
  const template = new URL(from.owner).pathname.slice(1);
  await admin.query(`create database ${pg.escapeIdentifier(name)} template ${pg.escapeIdentifier(template)} owner migrator`);
  await admin.end();
  return Object.fromEntries(Object.entries(from).map(([k, url]) => [k, (url as string).replace(/\/[^/]+$/, `/${name}`)])) as unknown as DatabaseUrls;
}

export async function dropDatabase(superuserUrl: string, database: string) {
  const admin = new pg.Client({ connectionString: superuserUrl });
  await admin.connect();
  await admin.query(`drop database if exists ${pg.escapeIdentifier(database)} with (force)`);
  await admin.end();
}
