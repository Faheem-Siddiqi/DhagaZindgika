import "server-only";
import { randomBytes } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "./admin";
import { digest } from "./security";
import { reviewRequest } from "./request-decision";
import { parseReplyCommand, hasTrustedSenderAuthentication } from "./email-reply-command.ts";

export function replyMailbox() {
  const address = z.email().parse((process.env.EMAIL_REPLY_ADDRESS || process.env.GMAIL_USER || "").trim());
  const [local, domain] = address.toLowerCase().split("@");
  return { local: local.split("+")[0], domain };
}

export async function createReplyAction(conversationId: string, reviewerId: string, email: string) {
  if (process.env.EMAIL_REPLIES_ENABLED !== "true") return null;
  const token = randomBytes(15).toString("hex");
  const mailbox = replyMailbox();
  const local = `${mailbox.local}+d-${token}`;
  if (local.length > 64) throw Error("Please configure a shorter EMAIL_REPLY_ADDRESS mailbox name.");
  await adminDb.doc("emailReplyActions/" + digest(token)).create({
    conversationId, reviewerId, email: z.email().parse(email.trim().toLowerCase()),
    expiresAt: Timestamp.fromMillis(Date.now() + 7 * 86400000), createdAt: Timestamp.now(),
  });
  return `${local}@${mailbox.domain}`;
}

export async function applyEmailReply(input: { recipient: string; sender: string; authenticationResult: string; text: string }) {
  const mailbox = replyMailbox();
  const recipient = input.recipient.trim().toLowerCase();
  const prefix = `${mailbox.local}+d-`;
  const [local, domain] = recipient.split("@");
  if (domain !== mailbox.domain || !local?.startsWith(prefix)) return { kind: "ignored" as const };
  const token = local.slice(prefix.length);
  if (!/^[a-f0-9]{30}$/.test(token)) return { kind: "ignored" as const };
  const authorization = (await adminDb.doc("emailReplyActions/" + digest(token)).get()).data();
  const sender = input.sender.trim().toLowerCase();
  if (!authorization || sender !== authorization.email || !hasTrustedSenderAuthentication(input.authenticationResult, sender, process.env.EMAIL_REPLY_AUTH_SERVER || "mx.google.com")) return { kind: "ignored" as const };
  if (authorization.expiresAt.toMillis() <= Date.now()) return { kind: "feedback" as const, email: sender, id: authorization.conversationId as string, message: "This email action has expired. Please sign in to Dhaga to review the request." };
  let command: ReturnType<typeof parseReplyCommand>;
  try { command = parseReplyCommand(input.text); }
  catch (error) { return { kind: "feedback" as const, email: sender, id: authorization.conversationId as string, message: (error as Error).message }; }
  try {
    const result = await reviewRequest({ id: authorization.conversationId, reviewerId: authorization.reviewerId, emailToken: token, ...command });
    return { kind: "feedback" as const, email: sender, id: authorization.conversationId as string,
      message: result.changed ? `Your request decision has been saved: ${command.status === "accepted" ? "accepted" : "declined"}. Your remarks are saved in Dhaga.` : "This email action was already processed. Your existing decision has not been changed." };
  } catch (error) {
    const message = (error as Error).message;
    if (!/^(Please |Access denied|Invalid status)/.test(message)) throw error;
    return { kind: "feedback" as const, email: sender, id: authorization.conversationId as string, message: "This request cannot be changed by this reply. It may already have been reviewed or your access may have changed. Please sign in to Dhaga." };
  }
}
