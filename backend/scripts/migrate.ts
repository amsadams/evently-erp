/** Applies migrations and sets the three roles' passwords. Needs DATABASE_DIRECT_URL (the owner) and the three role URLs. */
import { migrate, setRolePasswords } from "../src/database/migrate.js";

const need = (name: string) => { const v = process.env[name]; if (!v) { console.error(`${name} is missing`); process.exit(1); } return v; };
const owner = need("DATABASE_DIRECT_URL"), roles = ["DATABASE_URL", "DATABASE_PLATFORM_URL", "DATABASE_WORKER_URL"].map(need);
await migrate(owner, (line) => console.log(line));
await setRolePasswords(owner, roles);
console.log("Database is up to date.");
