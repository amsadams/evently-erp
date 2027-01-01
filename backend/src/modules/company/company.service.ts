import { z } from "zod";
import type { Database, Tx } from "../../database/database.js";
import { audit } from "../../shared/audit.js";
import type { TenantCtx } from "../../shared/context.js";
import { AppError } from "../../shared/errors.js";
import { MODULE_KEYS, MODULES, missingDependencies, neededBy, type ModuleKey } from "../../shared/modules.js";
import * as repo from "./company.repository.js";

/** One schema for each settings group. Later phases add theirs here with the rules that read them. */
export const SETTINGS = {
  workflow: z.strictObject({ allowSelfApproval: z.boolean().default(false).describe("Lets small teams approve their own documents. Each such approval is marked.") }),
};
export type SettingsGroup = keyof typeof SETTINGS;
export interface ProfileInput { name?: string | undefined; legalName?: string | null | undefined; email?: string | null | undefined; phone?: string | null | undefined; address?: string | null | undefined; stateCode?: string | null | undefined }

export const versionConflict = () => new AppError("VERSION_CONFLICT", "Someone else changed this. Reload and try again.");
const shape = (t: Awaited<ReturnType<typeof repo.profile>>) =>
  ({ id: t.id, slug: t.slug, name: t.name, legalName: t.legal_name, email: t.email, phone: t.phone, address: t.address, stateCode: t.state_code, version: t.version });

export type CompanyService = ReturnType<typeof createCompanyService>;

export function createCompanyService({ db }: { db: Database }) {
  async function setting<G extends SettingsGroup>(tx: Tx, tenantId: string, group: G) {
    const row = await repo.setting(tx, tenantId, group);
    return { value: SETTINGS[group].parse(row?.value ?? {}), version: row?.version ?? 0 };
  }

  return {
    setting,
    /** Refuses when the plan's user limit is reached. The lock makes invitations that arrive together wait their turn. */
    async requireSeat(tx: Tx, tenantId: string, when: "invite" | "accept" | "reactivate") {
      await repo.lock(tx, tenantId);
      const { max_users } = await repo.subscription(tx, tenantId);
      if (max_users === null) return;
      // An accepted invitation was already counted when it was sent.
      const used = (await repo.activeUsers(tx, tenantId)) + (when === "accept" ? 0 : await repo.openInvitations(tx, tenantId));
      if (used >= max_users) throw new AppError("PLAN_LIMIT_REACHED", `Your plan allows ${max_users} people, including open invitations.`);
    },
    async requireStorage(tx: Tx, tenantId: string, bytes: number) {
      await repo.lock(tx, tenantId);
      const { max_storage_bytes } = await repo.subscription(tx, tenantId);
      if (max_storage_bytes !== null && (await repo.storageBytes(tx, tenantId)) + bytes > max_storage_bytes) throw new AppError("PLAN_LIMIT_REACHED", "Your plan's file storage is full.");
    },

    profile: (ctx: TenantCtx) => db.transaction(ctx, async (tx) => shape(await repo.profile(tx, ctx.tenantId))),
    updateProfile: (ctx: TenantCtx, version: number, input: ProfileInput) => db.transaction(ctx, async (tx) => {
      const before = shape(await repo.profile(tx, ctx.tenantId));
      const columns = { name: input.name, legal_name: input.legalName, email: input.email, phone: input.phone, address: input.address, state_code: input.stateCode };
      const set = Object.fromEntries(Object.entries(columns).filter((e): e is [string, string | null] => e[1] !== undefined));
      const row = await repo.updateProfile(tx, ctx.tenantId, version, { ...set, updated_by: ctx.userId });
      if (!row) throw versionConflict();
      await audit(tx, ctx, { action: "company.updated", entityType: "company", entityId: ctx.tenantId, before, after: shape(row) });
      return shape(row);
    }),

    settings: (ctx: TenantCtx, group: SettingsGroup) => db.transaction(ctx, (tx) => setting(tx, ctx.tenantId, group)),
    saveSettings: (ctx: TenantCtx, group: SettingsGroup, version: number, input: unknown) => db.transaction(ctx, async (tx) => {
      const parsed = SETTINGS[group].safeParse(input);
      if (!parsed.success) throw new AppError("VALIDATION_FAILED", "Check the highlighted fields.", parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
      const before = (await setting(tx, ctx.tenantId, group)).value;
      const row = await repo.saveSetting(tx, ctx.tenantId, group, version, parsed.data, ctx.userId);
      if (!row) throw versionConflict();
      await audit(tx, ctx, { action: "settings.updated", entityType: "settings", entityId: group, before, after: parsed.data });
      return { value: parsed.data, version: row.version };
    }),

    modules: (ctx: TenantCtx) => db.transaction(ctx, async (tx) => {
      const enabled = await repo.enabledModules(tx, ctx.tenantId), plan = (await repo.subscription(tx, ctx.tenantId)).modules;
      return MODULE_KEYS.map((key) => ({ key, name: MODULES[key].name, needs: [...MODULES[key].needs], enabled: enabled.has(key) && plan.includes(key), inPlan: plan.includes(key) }));
    }),
    /** Turning a module off hides it and stops new entries. Nothing is deleted. */
    setModule: (ctx: TenantCtx, key: ModuleKey, on: boolean, reason: string) => db.transaction(ctx, async (tx) => {
      await repo.lock(tx, ctx.tenantId);
      const enabled = await repo.enabledModules(tx, ctx.tenantId);
      if (on && !(await repo.subscription(tx, ctx.tenantId)).modules.includes(key)) throw new AppError("PLAN_LIMIT_REACHED", `${MODULES[key].name} is not part of your plan.`);
      const blocking = on ? missingDependencies(key, enabled) : neededBy(key, enabled);
      if (blocking.length > 0) {
        const names = blocking.map((k) => MODULES[k].name).join(", "), details = blocking.map((k) => ({ path: k, message: MODULES[k].name }));
        throw on ? new AppError("DEPENDENCY_MISSING", `Turn on ${names} first.`, details) : new AppError("IN_USE", `Turn off ${names} first.`, details);
      }
      if (enabled.has(key) !== on) {
        await repo.setModule(tx, ctx.tenantId, key, on, ctx.userId, reason);
        await audit(tx, ctx, { action: on ? "module.enabled" : "module.disabled", entityType: "module", entityId: key, reason });
      }
      return { key, enabled: on };
    }),

    subscription: (ctx: TenantCtx) => db.transaction(ctx, async (tx) => {
      const s = await repo.subscription(tx, ctx.tenantId);
      return { status: s.status, trialEndsOn: s.trial_ends_on, currentPeriodEnd: s.current_period_end, plan: { code: s.code, name: s.name, maxUsers: s.max_users, maxStorageBytes: s.max_storage_bytes, modules: s.modules } };
    }),
    usage: (ctx: TenantCtx) => db.transaction(ctx, async (tx) => ({
      users: await repo.activeUsers(tx, ctx.tenantId), openInvitations: await repo.openInvitations(tx, ctx.tenantId), storageBytes: await repo.storageBytes(tx, ctx.tenantId),
    })),
  };
}
