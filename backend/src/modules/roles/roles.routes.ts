import { z } from "zod";
import { route } from "../../http/route.js";
import { ALL_PERMISSIONS, type Permission } from "../../shared/permissions.js";
import { done, OK } from "../auth/auth.schemas.js";
import type { RoleService } from "./roles.service.js";

const id = z.object({ id: z.uuid() });
const name = z.string().trim().min(2).max(60), description = z.string().trim().max(300);
const permissions = z.array(z.enum(ALL_PERMISSIONS as [Permission])).max(ALL_PERMISSIONS.length);
const role = z.object({ id: z.uuid(), key: z.string().nullable(), name: z.string(), description: z.string(), rank: z.int(), isSystem: z.boolean(), permissions: z.array(z.string()), members: z.int(), version: z.int() });

export function roleRoutes({ roles }: { roles: RoleService }) {
  return [
    route({ method: "GET", path: "/roles", summary: "Roles, highest first", access: { permission: "roles.view" }, response: z.array(role), handler: ({ ctx }) => roles.list(ctx) }),
    route({ method: "GET", path: "/roles/:id", summary: "One role", access: { permission: "roles.view" }, params: id, response: role, handler: ({ ctx, params }) => roles.get(ctx, params.id) }),
    route({ method: "POST", path: "/roles", summary: "Create a role", access: { permission: "roles.create" }, status: 201, body: z.strictObject({ name, description: description.default(""), rank: z.int().min(1).max(99), permissions }), response: role, handler: ({ ctx, body }) => roles.create(ctx, body) }),
    route({ method: "PATCH", path: "/roles/:id", summary: "Rename or describe a role", access: { permission: "roles.edit" }, versioned: true, params: id, body: z.strictObject({ name: name.optional(), description: description.optional() }), response: role, handler: ({ ctx, params, version, body }) => roles.update(ctx, params.id, version, body) }),
    route({ method: "PUT", path: "/roles/:id/permissions", summary: "Replace a role's permissions", access: { permission: "roles.edit" }, versioned: true, params: id, body: z.strictObject({ permissions }), response: role, handler: ({ ctx, params, version, body }) => roles.setPermissions(ctx, params.id, version, body.permissions) }),
    route({ method: "DELETE", path: "/roles/:id", summary: "Delete an unused custom role", access: { permission: "roles.delete" }, params: id, response: done, handler: async ({ ctx, params }) => { await roles.remove(ctx, params.id); return OK; } }),
  ];
}
