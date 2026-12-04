// Test/development overrides only; all credentials remain in the single .env file.
Object.assign(process.env, {
  NEXT_PUBLIC_USE_EMULATORS: "true",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-dhaga",
  FIREBASE_PROJECT_ID: "demo-dhaga",
  NEXT_PUBLIC_FIREBASE_API_KEY: "demo-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo-dhaga.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "demo-dhaga.appspot.com",
  FIREBASE_STORAGE_BUCKET: "demo-dhaga.appspot.com",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
  FIREBASE_STORAGE_EMULATOR_HOST: "127.0.0.1:9199",
  APP_BASE_URL: "http://localhost:3000",
  EMAIL_ENABLED: "false",
});
