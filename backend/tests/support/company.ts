import { randomUUID } from "node:crypto";
import { Database } from "../../src/database/database.js";
import type { Ctx } from "../../src/shared/context.js";
import { freshDatabase } from "./database.js";
import { DEFAULT_ACCOUNTS } from "../../src/shared/chart-of-accounts.js";

const urls = await freshDatabase();
export const api = new Database(urls.api, 8);
export const owner = new Database(urls.owner, 2);
export const worker = new Database(urls.worker, 4);
export const closeAll = () => Promise.all([api, owner, worker].map((d) => d.close()));

/** A company with the default accounts, for tests of shared services that need no staff. */
export async function bareCompany(): Promise<Ctx> {
  const tenantId = randomUUID();
  await owner.transaction({}, async (tx) => {
    await tx.insertInto("tenants").values({ id: tenantId, slug: `t-${tenantId.slice(0, 8)}`, name: "Bare" }).execute();
    for (const a of DEFAULT_ACCOUNTS) {
      const { id } = await tx.insertInto("accounts").values({ tenant_id: tenantId, code: a.code, name: a.name, type: a.type }).returning("id").executeTakeFirstOrThrow();
      if (a.mapping) await tx.insertInto("ledger_mappings").values({ tenant_id: tenantId, key: a.mapping, account_id: id }).execute();
    }
  });
  return { tenantId, userId: randomUUID(), ip: "127.0.0.1", correlationId: "test" };
}
