import type { TestProject } from "vitest/node";
import { createDatabase, startPostgres, type DatabaseUrls } from "../../scripts/lib/postgres.js";
import pg from "pg";

declare module "vitest" {
  export interface ProvidedContext { template: DatabaseUrls; superuserUrl: string }
}

export default async function setup(project: TestProject) {
  const server = await startPostgres("pg-test");
  const admin = new pg.Client({ connectionString: server.superuserUrl });
  await admin.connect();
  const dropAll = async () => {
    const { rows } = await admin.query<{ datname: string }>("select datname from pg_database where datname like 'test\\_%'");
    for (const { datname } of rows) await admin.query(`drop database ${pg.escapeIdentifier(datname)} with (force)`);
  };
  await dropAll(); // left by a run that was stopped half way
  project.provide("superuserUrl", server.superuserUrl);
  project.provide("template", await createDatabase(server.superuserUrl, server.port, "test_template"));
  return async () => {
    await dropAll();
    await admin.end();
    await server.stop();
  };
}
