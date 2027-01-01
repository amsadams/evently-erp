/** Regenerates src/database/types.ts from the migrations. "--check" only reports whether it is current. */
import { execFileSync } from "node:child_process";
import { createDatabase, dropDatabase, startPostgres } from "./lib/postgres.js";

const server = await startPostgres("pg-types");
const name = `types_${Date.now()}`;
let ok = true;
try {
  const urls = await createDatabase(server.superuserUrl, server.port, name);
  execFileSync(process.execPath, [
    "node_modules/kysely-codegen/dist/cli/bin.js", "--dialect", "postgres", "--url", urls.owner,
    "--default-schema", "erp", "--include-pattern", "erp.*", "--date-parser", "string",
    "--type-mapping", JSON.stringify({ int8: "number" }), "--out-file", "src/database/types.ts",
    ...(process.argv.includes("--check") ? ["--verify"] : []),
  ], { stdio: "inherit" });
} catch {
  ok = false;
} finally {
  await dropDatabase(server.superuserUrl, name);
  await server.stop();
}
process.exit(ok ? 0 : 1);
