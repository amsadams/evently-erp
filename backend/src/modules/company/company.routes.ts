import { z } from "zod";
import { route } from "../../http/route.js";
import { MODULE_KEYS } from "../../shared/modules.js";
import { email } from "../auth/auth.schemas.js";
import { SETTINGS, type CompanyService, type SettingsGroup } from "./company.service.js";

const optional = (max: number) => z.string().trim().min(1).max(max).nullable().optional();
const profileInput = z.strictObject({
  name: z.string().trim().min(1).max(200).optional(), legalName: optional(200), email: email.nullable().optional(), phone: optional(20), address: optional(500),
  stateCode: z.string().regex(/^\d{2}$/, "Use the two-digit GST state code.").nullable().optional(),
});
const profile = z.object({
  id: z.uuid(), slug: z.string(), name: z.string(), legalName: z.string().nullable(), email: z.string().nullable(), phone: z.string().nullable(),
  address: z.string().nullable(), stateCode: z.string().nullable(), version: z.int(),
});
const group = z.object({ group: z.enum(Object.keys(SETTINGS) as [SettingsGroup]) });
const settings = z.object({ value: z.record(z.string(), z.json()), version: z.int() });
const key = z.object({ key: z.enum(MODULE_KEYS) });
const reason = z.strictObject({ reason: z.string().trim().min(3).max(300) });
const moduleState = z.object({ key: z.string(), enabled: z.boolean() });

export function companyRoutes({ company }: { company: CompanyService }) {
  const read = { permission: "settings.view" } as const, write = { permission: "settings.manage_settings" } as const;
  const modules = { permission: "modules.manage_settings" } as const, subscription = { permission: "subscription.view" } as const;
  return [
    route({ method: "GET", path: "/tenant/profile", summary: "Company details", access: read, response: profile, handler: ({ ctx }) => company.profile(ctx) }),
    route({ method: "PATCH", path: "/tenant/profile", summary: "Change company details", access: write, versioned: true, body: profileInput, response: profile, handler: ({ ctx, version, body }) => company.updateProfile(ctx, version, body) }),
    route({ method: "GET", path: "/tenant/settings/:group", summary: "Settings group, with defaults", access: read, params: group, response: settings, handler: ({ ctx, params }) => company.settings(ctx, params.group) }),
    route({ method: "PUT", path: "/tenant/settings/:group", summary: "Save a settings group", access: write, versioned: true, params: group, body: z.record(z.string(), z.json()), response: settings,
      handler: ({ ctx, params, version, body }) => company.saveSettings(ctx, params.group, version, body) }),
    route({ method: "GET", path: "/tenant/modules", summary: "Optional modules", access: read, response: z.array(z.object({ key: z.string(), name: z.string(), needs: z.array(z.string()), enabled: z.boolean(), inPlan: z.boolean() })), handler: ({ ctx }) => company.modules(ctx) }),
    route({ method: "POST", path: "/tenant/modules/:key/enable", summary: "Turn a module on", access: modules, params: key, body: reason, response: moduleState, handler: ({ ctx, params, body }) => company.setModule(ctx, params.key, true, body.reason) }),
    route({ method: "POST", path: "/tenant/modules/:key/disable", summary: "Turn a module off, keeping its history", access: modules, params: key, body: reason, response: moduleState, handler: ({ ctx, params, body }) => company.setModule(ctx, params.key, false, body.reason) }),
    route({ method: "GET", path: "/tenant/subscription", summary: "Plan and status", access: subscription, handler: ({ ctx }) => company.subscription(ctx),
      response: z.object({ status: z.string(), trialEndsOn: z.string().nullable(), currentPeriodEnd: z.string().nullable(), plan: z.object({ code: z.string(), name: z.string(), maxUsers: z.int().nullable(), maxStorageBytes: z.int().nullable(), modules: z.array(z.string()) }) }) }),
    route({ method: "GET", path: "/tenant/usage", summary: "What the plan's limits are measured against", access: subscription, response: z.object({ users: z.int(), openInvitations: z.int(), storageBytes: z.int() }), handler: ({ ctx }) => company.usage(ctx) }),
  ];
}
