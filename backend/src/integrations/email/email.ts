export interface Email { to: string; subject: string; text: string }
export interface EmailSender { send(email: Email): Promise<void> }

/** Used until a provider is chosen. It fails, so the event stays in the outbox instead of looking sent. */
export const emailNotConfigured: EmailSender = { send: () => Promise.reject(new Error("No email provider is configured")) };
