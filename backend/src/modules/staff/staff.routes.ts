import { z } from "zod";
import { route } from "../../http/route.js";
import { listQuery } from "../../shared/query.js";
import { done, email, OK } from "../auth/auth.schemas.js";
import type { StaffService } from "./staff.service.js";

const id = z.object({ id: z.uuid() });
const moment = z.iso.datetime();
const person = z.object({
  id: z.uuid(), userId: z.uuid(), email: z.string(), fullName: z.string(), phone: z.string().nullable(), status: z.string(), createdAt: moment, version: z.int(),
  role: z.object({ id: z.uuid(), key: z.string().nullable(), name: z.string(), rank: z.int() }),
});
const invitation = z.object({ id: z.uuid(), email: z.string(), fullName: z.string(), roleName: z.string().nullable(), expiresAt: moment, createdAt: moment });
const query = listQuery(["fullName", "email", "createdAt"], { "filter[status]": z.enum(["active", "inactive"]).optional(), "filter[roleId]": z.uuid().optional() });

export function staffRoutes({ staff }: { staff: StaffService }) {
  const view = { permission: "staff.view" } as const, create = { permission: "staff.create" } as const, edit = { permission: "staff.edit" } as const;
  return [
    route({ method: "GET", path: "/staff", summary: "People in the company", access: view, query, response: z.array(person), handler: ({ ctx, query: q }) => staff.list(ctx, { ...q, status: q["filter[status]"], roleId: q["filter[roleId]"] }) }),
    // Before "/staff/:id", which would otherwise read "invitations" as an ID.
    route({ method: "GET", path: "/staff/invitations", summary: "Open invitations", access: view, response: z.array(invitation), handler: ({ ctx }) => staff.invitations(ctx) }),
    route({ method: "POST", path: "/staff/invitations", summary: "Invite someone by email", access: create, status: 201, body: z.strictObject({ email, fullName: z.string().trim().min(2).max(120), roleId: z.uuid() }), response: invitation, handler: ({ ctx, body }) => staff.invite(ctx, body) }),
    route({ method: "POST", path: "/staff/invitations/:id/revoke", summary: "Withdraw an invitation", access: create, params: id, response: done, handler: async ({ ctx, params }) => { await staff.revokeInvitation(ctx, params.id); return OK; } }),
    route({ method: "GET", path: "/staff/:id", summary: "One person", access: view, params: id, response: person, handler: ({ ctx, params }) => staff.get(ctx, params.id) }),
    route({ method: "PATCH", path: "/staff/:id", summary: "Change someone's role", access: edit, versioned: true, params: id, body: z.strictObject({ roleId: z.uuid() }), response: person, handler: ({ ctx, params, version, body }) => staff.changeRole(ctx, params.id, version, body.roleId) }),
    route({ method: "POST", path: "/staff/:id/activate", summary: "Let someone back in", access: edit, params: id, response: person, handler: ({ ctx, params }) => staff.activate(ctx, params.id) }),
    route({ method: "POST", path: "/staff/:id/deactivate", summary: "Stop someone's access at once", access: edit, params: id, response: person, handler: ({ ctx, params }) => staff.deactivate(ctx, params.id) }),
    route({ method: "POST", path: "/staff/:id/unlock", summary: "Clear failed sign-in attempts", access: edit, params: id, response: person, handler: ({ ctx, params }) => staff.unlock(ctx, params.id) }),
    route({ method: "POST", path: "/staff/:id/reset-password", summary: "Email someone a password link", access: edit, params: id, response: person, handler: ({ ctx, params }) => staff.sendPasswordReset(ctx, params.id) }),
  ];
}
