// Explicit, optional legacy-inbox migration. No messages or credentials are printed.
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, FieldPath } from "firebase-admin/firestore";
const emulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "true";
if (emulators) process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
if (!emulators && process.env.FIRESTORE_EMULATOR_HOST)
  throw Error("Remove emulator host variables for cloud migration.");
initializeApp({
  projectId: emulators ? "demo-dhaga" : process.env.FIREBASE_PROJECT_ID,
  ...(!emulators && process.env.FIREBASE_SERVICE_ACCOUNT_JSON
    ? {
        credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)),
      }
    : {}),
});
const db = getFirestore(),
  apply = process.argv.includes("--apply");
let cursor,
  count = 0;
while (true) {
  let q = db
    .collection("conversations")
    .orderBy(FieldPath.documentId())
    .limit(100);
  if (cursor) q = q.startAfter(cursor);
  const page = await q.get();
  if (page.empty) break;
  for (const doc of page.docs) {
    const c = doc.data();
    if (Array.isArray(c.participantIds) || !c.doctorId) continue;
    count++;
    if (apply)
      await db.runTransaction(async (tx) => {
        const current = await tx.get(doc.ref),
          v = current.data();
        if (!v || Array.isArray(v.participantIds)) return;
        tx.update(doc.ref, {
          participantIds: [v.doctorId],
          recipientIds: [v.doctorId],
          queueKey: v.doctorId,
        });
      });
  }
  cursor = page.docs.at(-1);
  if (page.size < 100) break;
}
console.log(
  `${apply ? "Migrated" : "Would migrate"} ${count} legacy conversations. Employee/contact details were not invented.`,
);
await db.terminate();
