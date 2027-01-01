import { createHash, createHmac } from "node:crypto";

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/**
 * The link token is calculated from the invitation's ID and a secret kept outside the database. The
 * worker can rebuild it to send the email, yet a copy of the database is not enough to use one.
 */
export const invitationToken = (pepper: string, invitationId: string) =>
  `${invitationId}.${createHmac("sha256", pepper).update(`invitation:${invitationId}`).digest("base64url")}`;
