import "server-only";
import { createHmac } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "./admin";
import { en as strings } from "./strings";
export const digest = (s: string, key = process.env.RECOVERY_PEPPER) => {
  if (
    !key ||
    (!process.env.FIRESTORE_EMULATOR_HOST &&
      (key.length < 32 || key.startsWith("local-")))
  )
    throw Error(strings.serverSecrets);
  return createHmac("sha256", key).update(s).digest("hex");
};

export async function limit(key: string, max: number) {
  const ref = adminDb
    .collection("limits")
    .doc(digest(key, process.env.RATE_LIMIT_SECRET));
  await adminDb.runTransaction(async (tx) => {
    const s = await tx.get(ref),
      d = s.data(),
      now = Date.now();
    if (d && d.until > now && d.count >= max)
      throw Error(strings.tooManyAttempts);
    tx.set(ref, {
      count: d && d.until > now ? d.count + 1 : 1,
      until: d && d.until > now ? d.until : now + 900000,
      expiresAt: Timestamp.fromMillis(now + 86400000),
    });
  });
}
