import { initializeApp, cert, deleteApp } from "firebase-admin/app";
if (!process.argv.includes("--apply")) throw Error("Use --apply to enable required Anonymous sign-in in the configured cloud project.");
const project = process.env.FIREBASE_PROJECT_ID;
if (!project || project.startsWith("demo-")) throw Error("A live Firebase project is required.");
const credentials = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "null");
if (credentials?.project_id !== project) throw Error("Credential project mismatch.");
const app = initializeApp({ projectId: project, credential: cert(credentials) });
try {
  const { access_token } = await app.options.credential.getAccessToken();
  const url = `https://identitytoolkit.googleapis.com/admin/v2/projects/${project}/config`;
  const headers = { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" };
  const current = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (!current.ok) throw Error(`Could not inspect provider settings: HTTP ${current.status}`);
  const config = await current.json();
  if (!config.signIn?.anonymous?.enabled) {
    const response = await fetch(url + "?updateMask=signIn.anonymous.enabled", { method: "PATCH", headers, body: JSON.stringify({ name: `projects/${project}/config`, signIn: { anonymous: { enabled: true } } }), signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error(`Could not enable guest sign-in: HTTP ${response.status}`);
    const saved = await response.json();
    if (!saved.signIn?.anonymous?.enabled) throw Error("Guest sign-in was not enabled.");
  }
  console.log("PASS: Anonymous guest sign-in is enabled. Other provider settings were preserved.");
} finally { await deleteApp(app); }
