import { z } from "zod";
import { route } from "../../http/route.js";
import { MODULE_KEYS } from "../../shared/modules.js";
import { email } from "../auth/auth.schemas.js";
import type { PlatformService } from "./platform.service.js";

const id = z.object({ id: z.uuid() });
const reason = z.strictObject({ reason: z.string().trim().min(3).max(300) });
const modules = z.array(z.enum(MODULE_KEYS)).max(MODULE_KEYS.length).transform((m) => [...new Set(m)]);
const planFields = { code: z.string().regex(/^[a-z0-9-]{2,40}$/), name: z.string().trim().min(2).max(80), maxUsers: z.int().min(1).nullable(), maxStorageBytes: z.int().min(1).nullable() };
const plan = z.object({ id: z.uuid(), code: z.string(), name: z.string(), maxUsers: z.int().nullable(), maxStorageBytes: z.int().nullable(), modules: z.array(z.string()), isActive: z.boolean() });
export const newTenant = z.strictObject({
  name: z.string().trim().min(2).max(200), slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/, "Use lower-case letters, numbers and hyphens."),
  planId: z.uuid(), trialDays: z.int().min(1).max(365).nullable(), modules, owner: z.strictObject({ email, fullName: z.string().trim().min(2).max(120) }),
});
const tenant = z.object({ id: z.uuid(), slug: z.string(), name: z.string(), status: z.string(), createdAt: z.iso.datetime(), plan: z.string(), subscription: z.string(), trialEndsOn: z.string().nullable() });
const state = z.object({ id: z.uuid(), status: z.string() });
const subscription = z.strictObject({ planId: z.uuid(), status: z.enum(["trial", "active", "past_due", "cancelled"]), trialEndsOn: z.iso.date().nullable().default(null), currentPeriodEnd: z.iso.date().nullable().default(null) })
  .refine((s) => s.status !== "trial" || s.trialEndsOn !== null, { path: ["trialEndsOn"], message: "A trial needs an end date." });

export function platformRoutes({ platform }: { platform: PlatformService }) {
  const access = "platform" as const;
  return [
    route({ method: "GET", path: "/platform/plans", summary: "Plans", access, response: z.array(plan), handler: ({ ctx }) => platform.plans(ctx) }),
    route({ method: "POST", path: "/platform/plans", summary: "Create a plan", access, status: 201, body: z.strictObject({ ...planFields, modules }), response: plan, handler: ({ ctx, body }) => platform.createPlan(ctx, body) }),
    route({ method: "GET", path: "/platform/tenants", summary: "Companies, newest first", access, query: z.strictObject({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) }), response: z.array(tenant), handler: ({ ctx, query }) => platform.tenants(ctx, query) }),
    route({ method: "POST", path: "/platform/tenants", summary: "Create a company and invite its owner", access, status: 201, body: newTenant, response: z.object({ id: z.uuid(), slug: z.string() }), handler: ({ ctx, body }) => platform.createTenant(ctx, body) }),
    route({ method: "POST", path: "/platform/tenants/:id/suspend", summary: "Stop a company's access", access, params: id, body: reason, response: state, handler: ({ ctx, params, body }) => platform.suspend(ctx, params.id, body.reason) }),
    route({ method: "POST", path: "/platform/tenants/:id/reactivate", summary: "Restore a company's access", access, params: id, body: reason, response: state, handler: ({ ctx, params, body }) => platform.reactivate(ctx, params.id, body.reason) }),
    route({ method: "PUT", path: "/platform/tenants/:id/subscription", summary: "Change a company's plan", access, params: id, body: subscription, response: z.object({ id: z.uuid(), planId: z.uuid(), status: z.string(), trialEndsOn: z.string().nullable(), currentPeriodEnd: z.string().nullable() }), handler: ({ ctx, params, body }) => platform.setSubscription(ctx, params.id, body) }),
  ];
}
