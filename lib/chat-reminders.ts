import "server-only";
import { adminAuth, adminDb } from "./admin";
import { configuredContact, portalUrl } from "./care-team";
import { notifyByEmail } from "./email";

export async function deliverChatReminder(id: string, recipientId: string) {
  const ref = adminDb.doc("conversations/" + id);
  const chat = (await ref.get()).data();
  if (chat?.status !== "accepted" || chat.doctorId !== recipientId || chat.privateAlerts !== true) return "skipped";
  const person = (await adminDb.doc("staff/" + recipientId).get()).data();
  if (!person?.active) return "skipped";
  try {
    const account = await adminAuth.getUser(recipientId);
    if (account.disabled || !account.email) return "skipped";
    const contact = configuredContact(account.email);
    const status = await notifyByEmail([contact?.notificationEmail || person.notificationEmail || account.email], portalUrl(id));
    await ref.update({ lastReminderStatus: status });
    return status;
  } catch { await ref.update({ lastReminderStatus: "failed" }).catch(() => {}); return "failed"; }
}
