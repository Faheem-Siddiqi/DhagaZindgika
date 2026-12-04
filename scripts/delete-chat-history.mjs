import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
const apply = process.argv.includes("--apply");
const emulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "true";
if (emulators) {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
  process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= "127.0.0.1:9199";
}
if (!emulators && (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST)) throw Error("Remove emulator hosts before using cloud Firebase.");
const projectId = emulators ? "demo-dhaga" : process.env.FIREBASE_PROJECT_ID;
if (!projectId) throw Error("Firebase project is not configured.");
initializeApp({ projectId, storageBucket: emulators ? "demo-dhaga.appspot.com" : process.env.FIREBASE_STORAGE_BUCKET,
  ...(!emulators && process.env.FIREBASE_SERVICE_ACCOUNT_JSON ? { credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)) } : {}) });
const db = getFirestore(), auth = getAuth();
const cutoff = Date.now();
const chats = await db.collection("conversations").get();
const selected = chats.docs.filter(doc => !doc.data().createdAt || doc.data().createdAt.toMillis() <= cutoff);
const ids = new Set(selected.map(doc => doc.id));
console.log(`Project ${projectId}: ${selected.length} existing chats selected. ${apply ? "Deleting" : "Preview only"}.`);
if (apply) {
  for (const doc of selected) {
    const voices = await doc.ref.collection("messages").where("kind", "==", "voice").limit(1).get();
    if (!voices.empty) await getStorage().bucket().deleteFiles({ prefix: `voices/${doc.id}/` });
    const guestId = doc.data().guestId;
    if (guestId && !(await db.doc("staff/" + guestId).get()).exists) {
      await auth.deleteUser(guestId).catch(error => { if (error.code !== "auth/user-not-found") throw error; });
    }
    await db.recursiveDelete(doc.ref);
    await db.doc("credentialJobs/" + doc.id).delete();
  }
  for (const name of ["recovery", "guestSessions", "trackingSessions", "employeeRequests", "uploads", "emailReplyActions", "emailReviewLinks"]) {
    const records = await db.collection(name).get();
    for (const doc of records.docs) if (ids.has(doc.data().conversationId)) await db.recursiveDelete(doc.ref);
  }
  console.log(`Deleted ${selected.length} chats with messages and linked access records.`);
}
