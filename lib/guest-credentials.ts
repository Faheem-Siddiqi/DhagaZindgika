import { appOrigin } from "./app-origin";
import "server-only";
import { randomBytes } from "node:crypto";
import { adminAuth, adminDb } from "./admin";
import { Timestamp } from "firebase-admin/firestore";

export async function issueGuestCredentials(id: string, owner: string) {
  const ref = adminDb.doc("conversations/" + id),
    c = (await ref.get()).data();
  if (!c || c.status !== "accepted" || c.doctorId !== owner)
    throw Error("Access denied.");
  if ((await adminDb.doc("staff/" + c.guestId).get()).exists)
    throw Error("Access denied.");
  // A single credential job prevents two admins/tabs from issuing conflicting passwords.
  const job = adminDb.doc("credentialJobs/" + id),
    nonce = randomBytes(16).toString("hex");
  await adminDb.runTransaction(async (tx) => {
    const [current, lease] = await Promise.all([tx.get(ref), tx.get(job)]);
    const v = current.data();
    if (!v || v.status !== "accepted" || v.doctorId !== owner)
      throw Error("Access denied.");
    if (lease.data()?.until > Date.now())
      throw Error("Please wait: chat credentials are being prepared.");
    tx.set(job, {
      nonce,
      until: Date.now() + 60000,
      expiresAt: Timestamp.fromMillis(Date.now() + 86400000),
    });
  });
  try {
    const username =
        c.chatUsername || "dhaga-" + randomBytes(8).toString("hex"),
      email = username + "@chat.dhaga.invalid",
      password = randomBytes(18).toString("base64url") + "Aa1!";
    const base = new URL(appOrigin());
    if (!["http:", "https:"].includes(base.protocol))
      throw Error("Invalid app base URL.");
    const url = new URL("/chat-login", base).toString();
    await adminAuth.updateUser(c.guestId, { email, password });
    await adminDb.runTransaction(async (tx) => {
      const current = (await tx.get(ref)).data();
      if (current?.status !== "accepted" || current.doctorId !== owner)
        throw Error("Access denied.");
      tx.update(ref, {
        chatUsername: username,
        credentialsReady: true,
        credentialsIssuedAt: Timestamp.now(),
      });
    });

    return {
      username,
      password,
      url,
    };
  } finally {
    await adminDb.runTransaction(async (tx) => {
      const lease = await tx.get(job);
      if (lease.data()?.nonce === nonce) tx.delete(job);
    });
  }
}
