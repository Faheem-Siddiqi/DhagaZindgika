import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { randomBytes } from "node:crypto";
// Run with node --env-file=.env.local scripts/bootstrap.mjs email@example.com admin|doctor
const [email, role = "admin", fullNameArg] = process.argv.slice(2);
if (!email || (!["admin", "doctor"].includes(role) && email !== "--admins"))
  throw Error("Provide email and admin|doctor, or --admins.");
const { cert } = await import("firebase-admin/app");
const emulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "true";
if (emulators) {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
}
if (
  !emulators &&
  (process.env.FIRESTORE_EMULATOR_HOST ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST)
)
  throw Error("Remove emulator host variables before cloud provisioning.");
initializeApp({
  projectId: emulators ? "demo-dhaga" : process.env.FIREBASE_PROJECT_ID,
  ...(!emulators && process.env.FIREBASE_SERVICE_ACCOUNT_JSON
    ? {
        credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)),
      }
    : {}),
});
const entries =
  email === "--admins"
    ? JSON.parse(process.env.ADMIN_ACCOUNTS_JSON || "[]")
    : [
        {
          email,
          fullName:
            fullNameArg ||
            (role === "doctor" ? "Care provider" : "Administrator"),
          whatsapp: process.env.ADMIN_DEFAULT_WHATSAPP || "+923075011252",
          password: randomBytes(18).toString("base64url") + "aA1!",
        },
      ];
if (!Array.isArray(entries) || !entries.length)
  throw Error("Configure ADMIN_ACCOUNTS_JSON first.");
for (const entry of entries) {
  if (
    !entry.fullName ||
    !/^\+[1-9]\d{7,14}$/.test(entry.whatsapp || "") ||
    !entry.email ||
    String(entry.password || "").length < 12
  )
    throw Error(
      "Each account requires fullName, email, a 12+ character password and international WhatsApp number.",
    );
  if (
    !emulators &&
    (String(entry.email).endsWith(".invalid") ||
      String(entry.password).startsWith("DUMMY-"))
  )
    throw Error("Replace dummy account credentials before cloud provisioning.");
}
for (const entry of entries) {
  let user,
    created = false;
  try {
    user = await getAuth().getUserByEmail(entry.email);
  } catch (e) {
    if (e.code !== "auth/user-not-found") throw e;
    user = await getAuth().createUser({
      email: entry.email,
      password: entry.password,
      displayName: entry.fullName,
    });
    created = true;
  }
  const ref = getFirestore().doc("staff/" + user.uid),
    existing = (await ref.get()).data();
  await ref.set(
    {
      role: entry.email.toLowerCase() === "faheem_siddiqi@yahoo.com" ? "admin" : "doctor",
      name: entry.name || entry.fullName,
      fullName: entry.fullName,
      whatsapp: entry.whatsapp,
      designation: entry.designation || "",
      email: entry.email,
      notificationEmail: entry.notificationEmail || process.env.ADMIN_DEFAULT_NOTIFICATION_EMAIL || entry.email,
      ...(entry.email.toLowerCase() === "faheem_siddiqi@yahoo.com" ? { mustChangePassword: false } : {}),
      ...(!existing
        ? { active: true, mustChangePassword: entry.email.toLowerCase() !== "faheem_siddiqi@yahoo.com", createdAt: Date.now() }
        : {}),
    },
    { merge: true },
  );
  console.log(
    (created ? "Created" : "Updated profile for") +
      " " +
      entry.email +
      (entry.email.toLowerCase() === "faheem_siddiqi@yahoo.com" ? " (owner password is managed in the server environment)." : " (temporary password change required for new accounts)."),
  );
  if (created && email !== "--admins")
    console.log("Temporary password: " + entry.password);
}

await getFirestore().terminate();
const { deleteApp, getApp } = await import("firebase-admin/app");
await deleteApp(getApp());
