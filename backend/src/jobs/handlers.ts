import type { Config } from "../config/config.js";
import type { Database } from "../database/database.js";
import type { EmailSender } from "../integrations/email/email.js";
import type { FileStorage } from "../integrations/storage/storage.js";
import { checkUploadedFile } from "../modules/files/files.service.js";
import { invitationToken } from "../shared/tokens.js";
import type { Handlers } from "./outbox-worker.js";

/** What happens after commit, by event type. Each one may run twice, so each must be safe to repeat. */
export function createHandlers({ config, db, storage, email }: { config: Config; db: Database; storage: FileStorage; email: EmailSender }): Handlers {
  return {
    "file.uploaded": (event) => checkUploadedFile({ db, storage }, event.ctx, String(event.payload.fileId)),

    "staff.invited": async (event) => {
      const id = String(event.payload.invitationId);
      const invitation = await db.transaction(event.ctx, (tx) => tx.selectFrom("invitations as i").innerJoin("tenants as t", "t.id", "i.tenant_id").select(["i.email", "i.full_name", "t.name as company"])
        .where("i.tenant_id", "=", event.ctx.tenantId).where("i.id", "=", id).where("i.accepted_at", "is", null).where("i.revoked_at", "is", null).executeTakeFirst());
      if (!invitation) return; // withdrawn or used before the email went out
      // After "#", so the token never reaches a server log or another site.
      const link = `${config.publicAppUrl}/invite#token=${encodeURIComponent(invitationToken(config.tokenPepper, id))}`;
      await email.send({
        to: invitation.email, subject: `Join ${invitation.company} on Evently`,
        text: `Hello ${invitation.full_name},\n\n${invitation.company} has invited you to Evently. Open this link within 72 hours to set your password:\n\n${link}\n\nIf you didn't expect this, ignore this email.`,
      });
    },
  };
}
