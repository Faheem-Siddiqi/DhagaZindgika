import "server-only";
import { randomBytes } from "node:crypto";
import { ImapFlow } from "imapflow";
import { simpleParser, type AddressObject } from "mailparser";
import { Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "./admin";
import { digest } from "./security";
import { applyEmailReply, replyMailbox } from "./email-reply-actions";
import { sendEmail } from "./email";
import { emailTemplate } from "./email-template";
import { portalUrl } from "./care-team";

export function createReplyMailboxClient(verifyOnly = false) {
  return new ImapFlow({
    host: process.env.EMAIL_IMAP_HOST || "imap.gmail.com",
    port: z.coerce.number().int().min(1).max(65535).parse(process.env.EMAIL_IMAP_PORT || "993"), secure: true,
    auth: { user: z.email().parse(process.env.EMAIL_IMAP_USER || process.env.GMAIL_USER || ""), pass: z.string().min(1).parse(process.env.EMAIL_IMAP_PASSWORD || process.env.GMAIL_APP_PASSWORD || "") },
    logger: false, disableAutoIdle: true, verifyOnly,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 10000,
    maxLiteralSize: 300000, maxResponseSize: 1000000,
  });
}

const addresses = (value: AddressObject | AddressObject[] | undefined) => (Array.isArray(value) ? value : value ? [value] : []).flatMap((item) => item.value.map((address) => address.address || ""));

export async function processEmailReplies() {
  if (process.env.EMAIL_REPLIES_ENABLED !== "true") return { enabled: false, processed: 0 };
  const client = createReplyMailboxClient();
  const lease = adminDb.doc("jobs/email-replies"), owner = randomBytes(16).toString("hex");
  const acquired = await adminDb.runTransaction(async (tx) => {
    const current = (await tx.get(lease)).data();
    if (current?.until?.toMillis() > Date.now()) return false;
    tx.set(lease, { owner, until: Timestamp.fromMillis(Date.now() + 90000) });
    return true;
  });
  if (!acquired) return { enabled: true, busy: true, processed: 0 };
  client.on("error", () => { /* Awaited operations report failures without logging mailbox data. */ });
  let processed = 0;
  const deadline = Date.now() + 45000;
  try {
    await client.connect();
    const lock = await client.getMailboxLock(process.env.EMAIL_IMAP_MAILBOX || "INBOX");
    try {
      const mailbox = replyMailbox();
      const found = await client.search({ since: new Date(Date.now() - 7 * 86400000), header: { to: `${mailbox.local}+d-` } }, { uid: true });
      const mailboxState = client.mailbox;
      if (!mailboxState) return { enabled: true, processed };
      const receiptFor = (uid: number) => adminDb.doc("emailReplyReceipts/" + digest(`${process.env.EMAIL_IMAP_USER || process.env.GMAIL_USER}:${mailboxState.path}:${mailboxState.uidValidity}:${uid}`));
      // Scan durable receipts in batches, so reading a reply in Gmail does not
      // prevent it from being handled and old completed messages do not starve new ones.
      const uids: number[] = [];
      const candidates = Array.isArray(found) ? found : [];
      for (let offset = 0; offset < candidates.length && uids.length < 20 && Date.now() < deadline; offset += 100) {
        const batch = candidates.slice(offset, offset + 100);
        const receipts = await adminDb.getAll(...batch.map(receiptFor));
        for (let index = 0; index < receipts.length && uids.length < 20; index++) {
          if (!receipts[index].data()?.complete) uids.push(batch[index]);
        }
      }
      for (const uid of uids) {
        if (Date.now() >= deadline) break;
        const receiptRef = receiptFor(uid);
        const previous = (await receiptRef.get()).data();
        if (previous?.complete) { await client.messageFlagsAdd(uid, ["\\Seen"], { uid: true }); continue; }
        let feedback = previous?.feedback as { email: string; id: string; message: string } | undefined;
        if (!previous) {
          const metadata = await client.fetchOne(uid, { size: true }, { uid: true });
          if (!metadata) continue;
          let result: Awaited<ReturnType<typeof applyEmailReply>> = { kind: "ignored" };
          if ((metadata.size || 0) <= 262144) {
            const message = await client.fetchOne(uid, { source: true }, { uid: true });
            if (!message || !message.source) continue;
            const mail = await simpleParser(message.source, { maxHtmlLengthToParse: 262144, skipTextToHtml: true, skipImageLinks: true });
            const senders = addresses(mail.from);
            const recipients = [...addresses(mail.to), ...addresses(mail.cc)];
            const matching = recipients.filter((address) => address.toLowerCase().startsWith(`${mailbox.local}+d-`) && address.toLowerCase().endsWith(`@${mailbox.domain}`));
            // Use only the first Authentication-Results header, added by the receiving server.
            const authentication = mail.headerLines.find((line) => line.key === "authentication-results")?.line || "";
            const autoSubmitted = String(mail.headers.get("auto-submitted") || "no").toLowerCase();
            if (senders.length === 1 && matching.length === 1 && autoSubmitted === "no") {
              result = await applyEmailReply({ recipient: matching[0], sender: senders[0], authenticationResult: authentication, text: mail.text || "" });
            }
          }
          if (result.kind === "feedback") feedback = { email: result.email, id: result.id, message: result.message };
          await receiptRef.set({ complete: !feedback, ...(feedback ? { feedback } : {}), expiresAt: Timestamp.fromMillis(Date.now() + 30 * 86400000) });
        }
        if (feedback) {
          const sent = await sendEmail({ to: feedback.email, subject: "Dhaga: your email reply update",
            ...emailTemplate({ heading: "An update on your reply", message: feedback.message, button: "Open Dhaga", url: portalUrl(feedback.id), note: "You can review the current request status and continue supporting the user in Dhaga." }) });
          if (sent !== "sent") continue;
          await receiptRef.update({ complete: true });
        }
        await client.messageFlagsAdd(uid, ["\\Seen"], { uid: true });
        processed++;
      }
    } finally { lock.release(); }
    return { enabled: true, processed };
  } finally {
    await client.logout().catch(() => client.close());
    await adminDb.runTransaction(async (tx) => { if ((await tx.get(lease)).data()?.owner === owner) tx.delete(lease); });
  }
}
