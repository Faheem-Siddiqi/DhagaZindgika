import { appOrigin } from "./app-origin";
import "server-only";
import { randomBytes } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { adminAuth, adminDb } from "./admin";
import { digest } from "./security";
import { reviewRequest } from "./request-decision";

export async function createEmailReviewLinks(id: string, reviewerId: string) {
  const token = randomBytes(32).toString("hex");
  await adminDb.doc("emailReviewLinks/" + digest(token)).create({ conversationId: id, reviewerId,
    expiresAt: Timestamp.fromMillis(Date.now() + 7 * 86400000), createdAt: Timestamp.now() });
  const url = new URL("/email-review", appOrigin());
  return { accept: `${url}#token=${token}&decision=accepted`, reject: `${url}#token=${token}&decision=declined` };
}

export async function inspectEmailReview(rawToken: string) {
  const token = z.string().regex(/^[a-f0-9]{64}$/).parse(rawToken);
  const link = (await adminDb.doc("emailReviewLinks/" + digest(token)).get()).data();
  if (!link || link.expiresAt.toMillis() <= Date.now()) throw Error("This review link has expired. Please sign in to Dhaga to review the request.");
  const [account, profile, request] = await Promise.all([
    adminAuth.getUser(link.reviewerId), adminDb.doc("staff/" + link.reviewerId).get(),
    adminDb.doc("conversations/" + link.conversationId).get(),
  ]);
  const p = profile.data(), c = request.data();
  if (account.disabled || !p?.active || !["admin", "doctor"].includes(p.role) || !c) throw Error("This review link is no longer available. Please sign in to Dhaga.");
  if (link.usedAt || c.status !== "pending") return { token, link, available: false as const, status: c.status as string };
  if (!(c.participantIds || []).includes(link.reviewerId)) throw Error("This request is no longer assigned to you. Please sign in to Dhaga.");
  return { token, link, available: true as const, status: c.status as string,
    employeeCode: String(c.employeeCode || "Not provided"), phone: String(c.whatsapp || "Not provided"),
    category: String(c.category || "General support") };
}

export async function submitEmailReview(token: string, status: "accepted" | "declined", remarks: string) {
  const review = await inspectEmailReview(token);
  if (!review.available) return { changed: false, status: review.status };
  return reviewRequest({ id: review.link.conversationId, reviewerId: review.link.reviewerId, linkToken: token,
    status, remarks: remarks.trim() });
}
