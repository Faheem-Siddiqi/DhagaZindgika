import { createEmailReviewLinks } from "./email-review";
import { adminDb } from "./admin";
import "server-only";
import { sendEmail, type EmailStatus } from "./email";
import { emailTemplate } from "./email-template";
import { createReplyAction } from "./email-reply-actions";

export async function notifyCareTeamRequest(people: { id: string; notificationEmail: string }[], id: string): Promise<EmailStatus> {
  const request = (await adminDb.doc("conversations/" + id).get()).data();
  const firstMessage = await adminDb.collection("conversations/" + id + "/messages").orderBy("createdAt", "asc").limit(1).get();
  const results = await Promise.all(people.map(async (person) => {
    try {
      const links = await createEmailReviewLinks(id, person.id);
      const replyTo = await createReplyAction(id, person.id, person.notificationEmail).catch(() => null);
      return await sendEmail({
        to: person.notificationEmail,
        replyTo: replyTo || undefined,
        subject: "Dhaga: a new care request is waiting",
        ...emailTemplate({
          heading: "Someone has reached out to your care team",
          message: replyTo ? "A new request is waiting for your review. You can respond here by email or use Accept or Reject below to open the review form." : "Review the request below. Choose Accept or Reject to open a confirmation form where you can add remarks. The request changes only after you confirm.",
          details: [{ label: "Employee ID", value: String(request?.employeeCode || "Not provided") }, { label: "Contact number", value: String(request?.whatsapp || "Not provided") }, { label: "Request category", value: String(request?.category || "General support") }, { label: "Message", value: String(firstMessage.docs[0]?.data().text || "Attachment included. Sign in to Dhaga to review it.") }],
          actions: [{ label: "Accept request", url: links.accept }, { label: "Reject request", url: links.reject }],
          instructions: replyTo ? ["Reply on the first line with one decision:", "ACCEPT", "DECLINE: Your remarks", "Example: ACCEPT: I am available to support you."] : [],
          note: replyTo ? "Reply from this email address. Remarks are optional when accepting and required when rejecting. Your reply is checked on the next scheduled mailbox check; we will email a confirmation when it is processed. This email action expires in 7 days and can be used once." : "These private review links expire in 7 days and can be used once. Keep this email private.",
        }),
      });
    } catch { return "failed" as const; }
  }));
  return results.every((result) => result === "sent") ? "sent" : results.every((result) => result === "unavailable") ? "unavailable" : "failed";
}
