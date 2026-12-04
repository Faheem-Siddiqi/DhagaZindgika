import "server-only";
import { adminDb } from "./admin";
import type { DocumentData } from "firebase-admin/firestore";

export async function requestQueueSnapshot(conversation: DocumentData) {
  const summary = await queueSnapshot(conversation.queueKey ?? "team");
  const ahead = conversation.status === "pending" ? await adminDb.collection("conversations")
    .where("queueKey", "==", conversation.queueKey ?? "team").where("status", "==", "pending")
    .where("createdAt", "<", conversation.createdAt).count().get() : null;
  return { ...summary, requestStatus: conversation.status, ticketNumber: conversation.status === "pending" || conversation.status === "declined" ? null : conversation.ticketNumber ?? null,
    position: ahead ? ahead.data().count + 1 : null, ahead: ahead?.data().count ?? 0 };
}

export async function queueSnapshot(queueKey: string) {
  const base = adminDb.collection("conversations").where("queueKey", "==", queueKey);
  const [waiting, active, opened] = await Promise.all([
    base.where("status", "==", "pending").count().get(),
    base.where("status", "==", "accepted").count().get(),
    base.orderBy("openedAt", "desc").limit(1).get(),
  ]);
  const latestOpenedTicket = opened.docs[0]?.data().ticketNumber;
  // Public queue progress contains numbers only, never IDs, names or messages.
  return { waiting: waiting.data().count, active: active.data().count,
    latestOpenedTicket: typeof latestOpenedTicket === "number" ? latestOpenedTicket : null };
}
