import type { ModuleKey } from "./modules.js";
import type { Permission } from "./permissions.js";

/** Who is acting and for which company. Every service call and every job carries one. */
export interface Ctx {
  tenantId: string;
  userId: string | null; // null for the system
  ip: string | null;
  correlationId: string | null;
  idempotency?: { key: string; hash: string; used?: boolean };
}

export interface RequestMeta { ip: string | null; userAgent: string | null; correlationId: string }
export interface UserCtx extends RequestMeta { userId: string; sessionId: string; secondFactor: boolean }

/** A signed-in person acting in a company they have been checked to belong to. */
export interface TenantCtx extends UserCtx {
  tenantId: string;
  membershipId: string;
  role: { id: string; key: string | null; rank: number };
  permissions: ReadonlySet<Permission>;
  modules: ReadonlySet<ModuleKey>;
  idempotency?: { key: string; hash: string; used?: boolean };
}
