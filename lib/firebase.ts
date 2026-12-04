import { initializeApp, getApps } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
const emulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "true";
const app =
  getApps()[0] ??
  initializeApp({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: emulators
      ? "demo-dhaga"
      : process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: emulators
      ? "demo-dhaga.appspot.com"
      : process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  });
export const auth = getAuth(app),
  db = getFirestore(app);
const g = globalThis as typeof globalThis & { dhagaEmulators?: boolean };
if (process.env.NEXT_PUBLIC_USE_EMULATORS === "true" && !g.dhagaEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  g.dhagaEmulators = true;
}
export { app };
