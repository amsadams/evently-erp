/**
 * Creates a company and invites its owner, from a terminal. For the first companies, before a platform
 * administrator can sign in with a second factor.
 * npm run tenant:create -- --name "Company" --slug company --plan <plan code> --email owner@example.com --owner "Full Name"
 */
import { parseArgs } from "node:util";
import { loadConfig } from "../src/config/config.js";
import { Database } from "../src/database/database.js";
import { newTenant } from "../src/modules/platform/platform.routes.js";
import { createPlatformService } from "../src/modules/platform/platform.service.js";

const text = { type: "string" } as const;
const { values: v } = parseArgs({ options: { name: text, slug: text, plan: text, email: text, owner: text, trial: text } });
const { config, connections } = loadConfig(process.env);
const platformDb = new Database(connections.platformUrl, 1);
try {
  const plan = await platformDb.transaction({}, (tx) => tx.selectFrom("plans").select("id").where("code", "=", v.plan ?? "").executeTakeFirst());
  const input = newTenant.safeParse({ name: v.name, slug: v.slug, planId: plan?.id, trialDays: v.trial ? Number(v.trial) : null, modules: [], owner: { email: v.email, fullName: v.owner } });
  if (!input.success) { console.error(input.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n")); process.exitCode = 1; }
  else {
    const made = await createPlatformService({ config, platformDb }).createTenant({ userId: null, ip: null, correlationId: "script" }, input.data);
    console.log(`Created ${made.slug} (${made.id}). The worker will email the invitation.`);
  }
} finally {
  await platformDb.close();
}
