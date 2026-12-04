import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { randomBytes } from "node:crypto";

// Preview by default; --apply removes only legacy sign-in credentials, never messages.
const apply = process.argv.includes("--apply");
const emulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "true";
if (emulators) {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
}
if (!emulators && (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST)) throw Error("Remove emulator hosts before connecting to live Firebase.");
initializeApp({ projectId: emulators ? "demo-dhaga" : process.env.FIREBASE_PROJECT_ID,
  ...(!emulators && process.env.FIREBASE_SERVICE_ACCOUNT_JSON ? { credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)) } : {}) });
const db = getFirestore(), auth = getAuth();
let count = 0;
for await (const doc of db.collection("conversations").stream()) {
  const c = doc.data();
  if (!c.chatUsername && !c.credentialsReady && !c.credentialsIssuedAt) continue;
  count++;
  if (!apply) continue;
  const staff = await db.doc("staff/" + c.guestId).get();
  if (staff.exists) throw Error("Refusing to alter a staff account.");
  const user = await auth.getUser(c.guestId).catch(error => {
    if (error.code === "auth/user-not-found") return null;
    throw error;
  });
  if (user?.email?.endsWith("@chat.dhaga.invalid")) {
    await auth.updateUser(c.guestId, { email: null, password: randomBytes(48).toString("base64url") });
    await auth.revokeRefreshTokens(c.guestId);
  }
  await doc.ref.update({ chatUsername: FieldValue.delete(), credentialsReady: FieldValue.delete(), credentialsIssuedAt: FieldValue.delete() });
  await db.doc("credentialJobs/" + doc.id).delete();
}
console.log(`${apply ? "Removed" : "Found"} legacy login details for ${count} chats. Chat history was preserved.`);
