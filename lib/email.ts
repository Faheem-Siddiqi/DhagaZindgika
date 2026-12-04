import "server-only";
import nodemailer from "nodemailer";
import { z } from "zod";
import { emailTemplate } from "./email-template.ts";

export type EmailStatus = "sent" | "unavailable" | "failed";
export type SendEmailParams = {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
};

export const defaultNotificationEmail = () =>
  process.env.ADMIN_DEFAULT_NOTIFICATION_EMAIL || "faheem_siddiqi@yahoo.com";

function createEmailTransport() {
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.trim();
  if (process.env.EMAIL_ENABLED !== "true" || !user || !pass) return null;
  return {
    user: z.email().parse(user),
    transport: nodemailer.createTransport({
      service: "gmail",
      auth: { user: z.email().parse(user), pass },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 5000,
      dnsTimeout: 5000,
      disableFileAccess: true,
      disableUrlAccess: true,
    }),
  };
}

// Server-side callers only. Each recipient gets a separate message for privacy.
// "sent" means SMTP accepted every recipient, not confirmed inbox delivery.
export async function sendEmail(params: SendEmailParams): Promise<EmailStatus> {
  let sender: ReturnType<typeof createEmailTransport> = null;
  try {
    const to = [...new Set(
      (Array.isArray(params.to) ? params.to : [params.to])
        .map((email) => z.email().parse(email.trim()).toLowerCase()),
    )];
    if (!to.length) return "unavailable";
    const subject = z.string().trim().min(1).max(998).parse(params.subject);
    if (/[\r\n]/.test(subject)) return "failed";
    const text = z.string().min(1).parse(params.text);
    const html = params.html === undefined ? undefined : z.string().parse(params.html);
    const replyTo = params.replyTo === undefined
      ? undefined : z.email().parse(params.replyTo.trim());
    sender = createEmailTransport();
    if (!sender) return "unavailable";
    const { user, transport } = sender;
    const results = await Promise.allSettled(to.map((address) =>
      transport.sendMail({
        from: { name: "Dhaga", address: user },
        to: address,
        subject,
        text,
        html,
        replyTo,
      }),
    ));
    return results.every((result) => result.status === "fulfilled" &&
      result.value.accepted.length > 0 && !result.value.rejected.length)
      ? "sent" : "failed";
  } catch {
    return "failed";
  } finally {
    sender?.transport.close();
  }
}

// Checks configuration, SMTP connectivity and authentication without sending email.
export async function verifyEmailConnection(): Promise<"ready" | "unavailable" | "failed"> {
  let sender: ReturnType<typeof createEmailTransport> = null;
  try {
    sender = createEmailTransport();
    if (!sender) return "unavailable";
    await sender.transport.verify();
    return "ready";
  } catch {
    return "failed";
  } finally {
    sender?.transport.close();
  }
}

// Called only after the database commit. SMTP problems must never reject a chat action.
export async function notifyByEmail(recipients: string[], url: string, event: "request" | "update" = "update"): Promise<EmailStatus> {
  return sendEmail({
    to: recipients,
    subject: event === "request" ? "Dhaga: you have a new care request" : "Dhaga: care-team update",
    ...emailTemplate({
      heading: event === "request" ? "Someone has reached out to you" : "You have a conversation update",
      message: event === "request" ? "A new care request is waiting for your review. Open Dhaga to read the message and respond." : "There is a new update in a conversation you are supporting. Open Dhaga to catch up and reply.",
      button: event === "request" ? "Review request" : "Open conversation",
      url,
      note: "Sign in with your care-team account. To protect privacy, personal details and messages are only shown in Dhaga.",
    }),
  });
}
