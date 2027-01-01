import type { JWTVerifyGetKey } from "jose";
import type { Config } from "./config/config.js";
import type { Database } from "./database/database.js";
import type { IdentityProvider } from "./integrations/identity/identity.js";
import type { FileStorage } from "./integrations/storage/storage.js";
import { createAccessService } from "./modules/access/access.service.js";
import { createAuditService } from "./modules/audit/audit.service.js";
import { createAuthService } from "./modules/auth/auth.service.js";
import { createCompanyService } from "./modules/company/company.service.js";
import { createFileService } from "./modules/files/files.service.js";
import { createMeService } from "./modules/me/me.service.js";
import { createPlatformService } from "./modules/platform/platform.service.js";
import { createRoleService } from "./modules/roles/roles.service.js";
import { createStaffService } from "./modules/staff/staff.service.js";
import type { Logger } from "./shared/logger.js";

export interface Dependencies { config: Config; db: Database; platformDb: Database; identity: IdentityProvider; storage: FileStorage; keys: JWTVerifyGetKey; logger: Logger }

export function createServices(d: Dependencies) {
  const company = createCompanyService(d), auth = createAuthService({ ...d, company });
  const roles = createRoleService(d);
  return {
    ...d, company, auth, roles,
    access: createAccessService(d), me: createMeService(d), staff: createStaffService({ ...d, company, roles, auth }),
    audit: createAuditService(d), files: createFileService({ ...d, company }), platform: createPlatformService(d),
  };
}
export type Services = ReturnType<typeof createServices>;
