import type { Request, Response } from "express";
import type { z } from "zod";
import type { RequestMeta, TenantCtx, UserCtx } from "../shared/context.js";
import type { ModuleKey } from "../shared/modules.js";
import type { Permission } from "../shared/permissions.js";
import type { Paged } from "../shared/query.js";

/**
 * public: no sign-in. signed-in: a person, no company needed. member: anyone in the company, and the
 * service decides what they see. platform: Evently's own administrators. Otherwise a named permission.
 */
export type Access = "public" | "signed-in" | "member" | "platform" | { permission: Permission };
type CtxFor<A> = A extends "public" ? RequestMeta : A extends "signed-in" | "platform" ? UserCtx : TenantCtx;
type Out<S> = S extends z.ZodType ? z.output<S> : undefined;

export interface RouteSpec<A extends Access, P, Q, B, R extends z.ZodType> {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  summary: string;
  access: A;
  module?: ModuleKey;
  params?: P; query?: Q; body?: B;
  /** Only the fields declared here leave the server. */
  response: R;
  status?: 200 | 201 | 202;
  /** Needs If-Match with the version that was read. */
  versioned?: true;
  /** Needs Idempotency-Key. The service must run its work through once(). */
  idempotent?: true;
  /** Uses the refresh cookie, so the request must prove it came from our own app. */
  cookie?: true;
  /** Strict limit for each address, for routes where someone could guess a password or token. */
  guarded?: true;
  handler: (input: { ctx: CtxFor<A>; params: Out<P>; query: Out<Q>; body: Out<B>; version: number; req: Request; res: Response }) => Promise<z.input<R> | Paged<z.input<R>>>;
}
type Schema = z.ZodType | undefined;
export type AnyRoute = Omit<RouteSpec<Access, Schema, Schema, Schema, z.ZodType>, "handler"> & { handler: (input: never) => Promise<unknown> };

/**
 * The only way to add an endpoint. `access` has no default, so a route can't exist without saying who
 * may use it. The handler is the controller: it calls one service and holds no rules.
 */
export function route<const A extends Access, R extends z.ZodType, P extends Schema = undefined, Q extends Schema = undefined, B extends Schema = undefined>(spec: RouteSpec<A, P, Q, B, R>): AnyRoute {
  return spec;
}
