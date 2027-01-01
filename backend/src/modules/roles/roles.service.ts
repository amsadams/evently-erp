import type { Database, Tx } from "../../database/database.js";
import { audit } from "../../shared/audit.js";
import type { TenantCtx } from "../../shared/context.js";
import { AppError, notFound } from "../../shared/errors.js";
import type { Permission } from "../../shared/permissions.js";
import { OWNER } from "../../shared/roles.js";
import { versionConflict } from "../company/company.service.js";
import * as repo from "./roles.repository.js";

const forbidden = (message: string) => new AppError("FORBIDDEN", message);
const shape = (r: NonNullable<Awaited<ReturnType<typeof repo.get>>>) =>
  ({ id: r.id, key: r.key, name: r.name, description: r.description, rank: r.rank, isSystem: r.is_system, permissions: r.permissions, members: Number(r.members ?? 0), version: r.version });
export type Role = ReturnType<typeof shape>;

/** Nobody can hand out a permission they don't hold themselves. */
function requireHeld(ctx: TenantCtx, permissions: readonly string[]) {
  const held: ReadonlySet<string> = ctx.permissions;
  if (permissions.some((p) => !held.has(p))) throw forbidden("You can't give a permission you don't have yourself.");
}

export type RoleService = ReturnType<typeof createRoleService>;

export function createRoleService({ db }: { db: Database }) {
  const find = async (tx: Tx, ctx: TenantCtx, id: string) => { const r = await repo.get(tx, ctx.tenantId, id); if (!r) throw notFound("Role"); return shape(r); };
  async function editable(tx: Tx, ctx: TenantCtx, id: string) {
    await repo.lock(tx, ctx.tenantId, id);
    const role = await find(tx, ctx, id);
    if (role.rank >= ctx.role.rank) throw forbidden("You can only change roles below your own.");
    return role;
  }

  return {
    /** For inviting someone or changing their role. Only an owner can make another owner. */
    async requireAssignable(tx: Tx, ctx: TenantCtx, id: string): Promise<Role> {
      await repo.lock(tx, ctx.tenantId, id);
      const role = await find(tx, ctx, id);
      if (role.rank >= ctx.role.rank && !(role.key === OWNER && ctx.role.key === OWNER)) throw forbidden("You can only give a role below your own.");
      requireHeld(ctx, role.permissions);
      return role;
    },

    list: (ctx: TenantCtx) => db.transaction(ctx, async (tx) => (await repo.list(tx, ctx.tenantId)).map(shape)),
    get: (ctx: TenantCtx, id: string) => db.transaction(ctx, (tx) => find(tx, ctx, id)),
    create: (ctx: TenantCtx, input: { name: string; description: string; rank: number; permissions: Permission[] }) => db.transaction(ctx, async (tx) => {
      if (input.rank >= ctx.role.rank) throw forbidden("You can only create roles below your own.");
      requireHeld(ctx, input.permissions);
      const { id } = await repo.insert(tx, { tenant_id: ctx.tenantId, name: input.name, description: input.description, rank: input.rank, created_by: ctx.userId });
      await repo.setPermissions(tx, ctx.tenantId, id, [...new Set(input.permissions)]);
      const role = await find(tx, ctx, id);
      await audit(tx, ctx, { action: "role.created", entityType: "role", entityId: id, after: role });
      return role;
    }),
    update: (ctx: TenantCtx, id: string, version: number, input: { name?: string | undefined; description?: string | undefined }) => db.transaction(ctx, async (tx) => {
      const before = await editable(tx, ctx, id);
      if (before.isSystem && input.name !== undefined && input.name !== before.name) throw forbidden("Built-in roles keep their name.");
      const set = { ...(input.name === undefined ? {} : { name: input.name }), ...(input.description === undefined ? {} : { description: input.description }), updated_by: ctx.userId };
      if (!(await repo.update(tx, ctx.tenantId, id, version, set))) throw versionConflict();
      const after = await find(tx, ctx, id);
      await audit(tx, ctx, { action: "role.updated", entityType: "role", entityId: id, before, after });
      return after;
    }),
    setPermissions: (ctx: TenantCtx, id: string, version: number, permissions: Permission[]) => db.transaction(ctx, async (tx) => {
      const before = await editable(tx, ctx, id);
      requireHeld(ctx, permissions);
      if (!(await repo.update(tx, ctx.tenantId, id, version, { updated_by: ctx.userId }))) throw versionConflict();
      await repo.setPermissions(tx, ctx.tenantId, id, [...new Set(permissions)]);
      const after = await find(tx, ctx, id);
      await audit(tx, ctx, { action: "role.permissions_changed", entityType: "role", entityId: id, before: { permissions: before.permissions }, after: { permissions: after.permissions } });
      return after;
    }),
    remove: (ctx: TenantCtx, id: string) => db.transaction(ctx, async (tx) => {
      const before = await editable(tx, ctx, id);
      if (before.isSystem) throw new AppError("IN_USE", "Built-in roles can't be deleted.");
      if (before.members > 0 || (await repo.openInvitations(tx, ctx.tenantId, id))) throw new AppError("IN_USE", "People still have this role. Give them another one first.");
      await repo.remove(tx, ctx.tenantId, id);
      await audit(tx, ctx, { action: "role.deleted", entityType: "role", entityId: id, before });
    }),
  };
}
