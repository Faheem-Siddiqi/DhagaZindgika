// Explicit cloud probe; never prints tokens, credentials, account data or messages.
import { initializeApp, cert, deleteApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
if (!process.argv.includes("--cloud"))
  throw Error("Pass --cloud to explicitly probe the configured real project.");
for (const name of [
  "FIRESTORE_EMULATOR_HOST",
  "FIREBASE_AUTH_EMULATOR_HOST",
  "FIREBASE_STORAGE_EMULATOR_HOST",
])
  delete process.env[name];
const project = process.env.FIREBASE_PROJECT_ID;
if (!project || project.startsWith("demo-"))
  throw Error("Configure a real Firebase project first.");
let failures = 0;
const result = (label, ok, detail) => {
  console.log(
    `${ok ? "PASS" : "BLOCKED"}: ${label}${detail ? " — " + detail : ""}`,
  );
  if (!ok) failures++;
};
let app;
try {
  const credentials = JSON.parse(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "null",
  );
  if (!credentials?.private_key || credentials.project_id !== project)
    throw Error("missing-or-mismatched-credentials");
  app = initializeApp({ projectId: project, credential: cert(credentials) });
  try {
    await getAuth(app).listUsers(1);
    result("Cloud Admin Authentication", true);
  } catch (e) {
    result(
      "Cloud Admin Authentication",
      false,
      e.code || "authorization-failed",
    );
  }
  try {
    const { access_token } = await app.options.credential.getAccessToken();
    const r = await fetch(
      `https://identitytoolkit.googleapis.com/admin/v2/projects/${project}/config`,
      {
        headers: { Authorization: `Bearer ${access_token}` },
        signal: AbortSignal.timeout(15000),
      },
    );
    if (r.ok) {
      const c = await r.json();
      console.log(
        "Auth provider settings:",
        JSON.stringify({
          anonymous: c.signIn?.anonymous?.enabled === true,
          emailPassword: c.signIn?.email?.enabled === true,
          signupDisabled: c.client?.permissions?.disabledUserSignup === true,
        }),
      );
    }
  } catch {
    /* Sign-in probe below remains authoritative. */
  }
  const db = getFirestore(app);
  try {
    await db.doc("dhagaConnectionChecks/connectivity").get();
    result("Actual cloud Firestore read", true);
  } catch (e) {
    result(
      "Actual cloud Firestore read",
      false,
      String(e.code || "connection-failed") +
        ": " +
        String(e.details || "").slice(0, 350),
    );
  }
  await db.terminate();
} catch {
  result(
    "Server credentials",
    false,
    "Missing, malformed or for a different project.",
  );
} finally {
  if (app) await deleteApp(app);
}
const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
let idToken;
try {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(key || "")}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ returnSecureToken: true }),
      signal: AbortSignal.timeout(15000),
    },
  );
  const body = await response.json();
  idToken = body.idToken;
  result(
    "Cloud anonymous sign-in",
    response.ok,
    body.error?.message?.split(" : ")[0],
  );
  const rules = await fetch(
    `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/conversations/dhaga-connectivity-probe-nonexistent`,
    {
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
      signal: AbortSignal.timeout(15000),
    },
  );
  const denial = await rules.json();
  result(
    "Unassigned guest cannot read a conversation",
    rules.status === 403 && denial.error?.status === "PERMISSION_DENIED",
    `HTTP ${rules.status}: ${String(denial.error?.message || "denied").slice(0, 300)}`,
  );
} catch {
  result(
    "Cloud client connectivity",
    false,
    "Network or service configuration unavailable.",
  );
} finally {
  if (idToken) {
    try {
      const response = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken }),
          signal: AbortSignal.timeout(15000),
        },
      );
      result("Probe guest cleanup", response.ok);
    } catch {
      result(
        "Probe guest cleanup",
        false,
        "Remove the temporary anonymous probe user in Firebase Console.",
      );
    }
  }
}
process.exitCode = failures ? 1 : 0;
