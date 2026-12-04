import "server-only";
import { assertDeploymentEnvironment } from "./deployment-env";
assertDeploymentEnvironment();
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
const emulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "true";
if (emulators) {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
  process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= "127.0.0.1:9199";
}
if (
  !emulators &&
  (process.env.FIRESTORE_EMULATOR_HOST ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    process.env.FIREBASE_STORAGE_EMULATOR_HOST)
)
  throw Error("Remove emulator hosts before connecting to live Firebase.");
const app =
  getApps()[0] ??
  initializeApp({
    projectId: emulators ? "demo-dhaga" : process.env.FIREBASE_PROJECT_ID,
    storageBucket: emulators
      ? "demo-dhaga.appspot.com"
      : process.env.FIREBASE_STORAGE_BUCKET,
    ...(!emulators && process.env.FIREBASE_SERVICE_ACCOUNT_JSON
      ? {
          credential: cert(
            JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),
          ),
        }
      : {}),
  });
export const adminAuth = getAuth(app),
  adminDb = getFirestore(app);
export { app as adminApp };
