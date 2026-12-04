import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminAuth, adminDb } from "./admin";
import { digest } from "./security";

export async function reviewRequest(input: { id: string; reviewerId: string; status: "accepted" | "declined" | "completed"; remarks: string; emailToken?: string; linkToken?: string }) {
  const remarks = z.string().trim().max(2000).parse(input.remarks);
  if (input.status !== "accepted" && !remarks) throw Error("Please include your remarks.");
  // Disabled Auth accounts must not retain email decision access.
  const account = await adminAuth.getUser(input.reviewerId).catch((error) => {
    if (error.code === "auth/user-not-found") throw Error("Access denied.");
    throw error;
  });
  if (account.disabled) throw Error("Access denied.");
  return adminDb.runTransaction(async (tx) => {
    const ref = adminDb.doc("conversations/" + input.id);
    const profileRef = adminDb.doc("staff/" + input.reviewerId);
    const replyRef = input.emailToken ? adminDb.doc("emailReplyActions/" + digest(input.emailToken)) : input.linkToken ? adminDb.doc("emailReviewLinks/" + digest(input.linkToken)) : null;
    const [request, reviewer, reply] = await Promise.all([tx.get(ref), tx.get(profileRef), replyRef ? tx.get(replyRef) : Promise.resolve(null)]);
    const c = request.data(), profile = reviewer.data(), authorization = reply?.data();
    if (!c || !profile?.active || !["admin", "doctor"].includes(profile.role)) throw Error("Access denied.");
    if (!replyRef && profile.mustChangePassword !== false) throw Error("Please update your password before reviewing requests.");
    if (replyRef) {
      if (!authorization || authorization.reviewerId !== input.reviewerId || authorization.conversationId !== input.id || authorization.expiresAt.toMillis() <= Date.now()) throw Error("Please sign in to Dhaga. This email action has expired.");
      if (authorization.usedAt) return { changed: false, status: authorization.status as string };
    }
    const pendingAccess = c.status === "pending" && (c.participantIds || []).includes(input.reviewerId);
    const ownerAccess = c.status === "accepted" && c.doctorId === input.reviewerId;
    if (!pendingAccess && !ownerAccess) throw Error("Please sign in to Dhaga. This request has already been reviewed or is not assigned to you.");
    if (!((c.status === "pending" && ["accepted", "declined"].includes(input.status)) || (ownerAccess && input.status === "completed"))) throw Error("Invalid status transition.");
    const lockRef = c.employeeCode ? adminDb.doc("employeeRequests/" + digest(c.employeeCode)) : null;
    const held = lockRef ? (await tx.get(lockRef)).data() : undefined;
    const counterRef = input.status === "accepted" ? adminDb.doc("queueCounters/" + (c.queueKey || "team")) : null;
    const counter = counterRef ? (await tx.get(counterRef)).data() : undefined;
    const ticketNumber = counterRef ? Number(counter?.lastNumber || 0) + 1 : undefined;
    if (counterRef) tx.set(counterRef, { lastNumber: ticketNumber });
    if (lockRef) {
      if (input.status === "accepted") {
        if (held && held.conversationId !== input.id && ["pending", "accepted"].includes(held.status)) throw Error("Please continue the existing request for this employee code.");
        tx.set(lockRef, { conversationId: input.id, guestId: c.guestId, status: "accepted" });
      } else if (held?.conversationId === input.id) tx.delete(lockRef);
    }
    tx.update(ref, {
      ...(input.status === "accepted" ? { ticketNumber, credentialsReady: false, openedAt: FieldValue.serverTimestamp() } : {}),
      ...(input.status === "declined" ? { ticketNumber: FieldValue.delete() } : {}),
      doctorId: input.reviewerId, participantIds: [input.reviewerId],
      acceptedByName: profile.fullName || profile.name || "Care team",
      status: input.status, remarks, decisionSource: input.linkToken ? "email-link" : replyRef ? "email" : "platform",
      updatedAt: FieldValue.serverTimestamp(), guestUnread: FieldValue.increment(1),
    });
    if (replyRef) tx.update(replyRef, { usedAt: FieldValue.serverTimestamp(), status: input.status });
    return { changed: true, status: input.status };
  });
}

// Email-link reviews use the same atomic assignment and ticket rules.
