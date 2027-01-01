import { z } from "zod";
import { route } from "../../http/route.js";
import { AppError } from "../../shared/errors.js";
import type { AccessService } from "../access/access.service.js";
import { done, OK } from "../auth/auth.schemas.js";
import type { MeService } from "./me.service.js";

const moment = z.iso.datetime();
const me = z.object({
  id: z.uuid(), email: z.string().nullable(), fullName: z.string().nullable(), phone: z.string().nullable(),
  companies: z.array(z.object({ id: z.uuid(), name: z.string(), slug: z.string() })),
  current: z.object({
    tenantId: z.uuid(), membershipId: z.uuid(), role: z.object({ id: z.uuid(), key: z.string().nullable(), rank: z.int() }),
    permissions: z.array(z.string()), legacyPermissions: z.array(z.string()).describe("Codes used by the current screens, until they move to `permissions`"), modules: z.array(z.string()),
  }).nullable(),
});
const preferences = z.record(z.string().max(60), z.json()).refine((v) => JSON.stringify(v).length <= 20_000, "Preferences are too large.");
const session = z.object({ id: z.uuid(), createdAt: moment, lastSeenAt: moment, ip: z.string().nullable(), device: z.string().nullable(), current: z.boolean() });

export function meRoutes({ me: service, access }: { me: MeService; access: AccessService }) {
  return [
    route({ method: "GET", path: "/me", summary: "Your profile, companies and access", access: "signed-in", response: me,
      handler: async ({ ctx, req }) => {
        const wanted = z.uuid().optional().safeParse(req.get("x-tenant-id"));
        if (!wanted.success) throw new AppError("BAD_REQUEST", "X-Tenant-Id is not valid.");
        // Without a usable company this still answers, so the app can offer a choice.
        const current = await access.tenant(ctx, wanted.data, false).catch((e: unknown) => { if (e instanceof AppError && e.status < 500) return null; throw e; });
        return service.get(ctx, current);
      } }),
    route({ method: "GET", path: "/me/preferences", summary: "Your saved layout and theme", access: "member", response: z.record(z.string(), z.json()), handler: ({ ctx }) => service.preferences(ctx) as Promise<Record<string, z.core.util.JSONType>> }),
    route({ method: "PUT", path: "/me/preferences", summary: "Save your layout and theme", access: "member", body: preferences, response: z.record(z.string(), z.json()),
      handler: ({ ctx, body }) => service.savePreferences(ctx, body) as Promise<Record<string, z.core.util.JSONType>> }),
    route({ method: "GET", path: "/me/sessions", summary: "Where you are signed in", access: "signed-in", response: z.array(session), handler: ({ ctx }) => service.sessions(ctx) }),
    route({ method: "DELETE", path: "/me/sessions/:id", summary: "End one of your sessions", access: "signed-in", params: z.object({ id: z.uuid() }), response: done,
      handler: async ({ ctx, params }) => { await service.endSession(ctx, params.id); return OK; } }),
  ];
}
