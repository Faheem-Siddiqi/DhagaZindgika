import { appOrigin } from "./app-origin.ts";
import { isOwnerEmail } from "./team-policy.ts";
type Env = Record<string, string | undefined>;
export function deploymentEnvironmentIssues(env: Env) {
  const issues: string[] = [];
  const requireValue = (key: string) => { if (!env[key]?.trim()) issues.push(`${key} is required.`); };
  for (const key of ["NEXT_PUBLIC_USE_EMULATORS", "NEXT_PUBLIC_ENABLE_STORAGE", "EMAIL_ENABLED", "EMAIL_REPLIES_ENABLED", "TRUST_PROXY"]) if (!["true", "false"].includes(env[key] || "")) issues.push(`${key} must be true or false.`);
  if (env.NEXT_PUBLIC_USE_EMULATORS !== "false") issues.push("NEXT_PUBLIC_USE_EMULATORS must be false on Vercel.");
  for (const key of ["FIREBASE_AUTH_EMULATOR_HOST", "FIRESTORE_EMULATOR_HOST", "FIREBASE_STORAGE_EMULATOR_HOST"]) if (env[key]) issues.push(`Remove ${key} from hosted environments.`);
  for (const key of ["NEXT_PUBLIC_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", "NEXT_PUBLIC_FIREBASE_PROJECT_ID", "NEXT_PUBLIC_FIREBASE_APP_ID", "FIREBASE_PROJECT_ID", "FIREBASE_SERVICE_ACCOUNT_JSON", "ADMIN_ACCOUNTS_JSON"]) requireValue(key);
  if (env.FIREBASE_PROJECT_ID !== env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) issues.push("Server and browser Firebase project IDs must match.");
  if (env.FIREBASE_PROJECT_ID?.startsWith("demo-") || env.NEXT_PUBLIC_FIREBASE_API_KEY === "demo-key" || env.NEXT_PUBLIC_FIREBASE_APP_ID === "demo-app") issues.push("Replace demo Firebase identifiers with live Web app settings.");
  try {
    const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON || "null");
    if (!account?.private_key || !account?.client_email || account.project_id !== env.FIREBASE_PROJECT_ID) issues.push("FIREBASE_SERVICE_ACCOUNT_JSON must contain a credential for FIREBASE_PROJECT_ID.");
  } catch { issues.push("FIREBASE_SERVICE_ACCOUNT_JSON must be valid JSON without surrounding shell quotes."); }
  for (const key of ["RECOVERY_PEPPER", "RATE_LIMIT_SECRET"]) if (!env[key] || env[key]!.length < 32 || /^(local-|DUMMY-|REPLACE)/i.test(env[key]!)) issues.push(`${key} must be a private random value of at least 32 characters.`);
  if (env.RECOVERY_PEPPER && env.RECOVERY_PEPPER === env.RATE_LIMIT_SECRET) issues.push("RECOVERY_PEPPER and RATE_LIMIT_SECRET must be different.");
  try {
    const owners = JSON.parse(env.ADMIN_ACCOUNTS_JSON || "null");
    if (!Array.isArray(owners) || owners.length !== 1 || !isOwnerEmail(owners[0]?.email) || typeof owners[0]?.password !== "string" || owners[0].password.length < 12 || /^(DUMMY-|REPLACE)/i.test(owners[0].password) || !/^\+[1-9]\d{7,14}$/.test(owners[0].whatsapp || "")) issues.push("ADMIN_ACCOUNTS_JSON must contain only the Faheem owner account with a real password and international WhatsApp number.");
  } catch { issues.push("ADMIN_ACCOUNTS_JSON must be valid JSON without surrounding shell quotes."); }
  if (env.EMAIL_ENABLED === "true") { requireValue("GMAIL_USER"); requireValue("GMAIL_APP_PASSWORD"); }
  if (env.NEXT_PUBLIC_ENABLE_STORAGE === "true") {
    requireValue("FIREBASE_STORAGE_BUCKET"); requireValue("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET");
    if (env.FIREBASE_STORAGE_BUCKET !== env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET) issues.push("Server and browser Firebase storage buckets must match.");
  }
  if (env.NEXT_PUBLIC_FIREBASE_VAPID_KEY) requireValue("NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID");
  if (env.EMAIL_REPLIES_ENABLED === "true") {
    if (env.EMAIL_ENABLED !== "true") issues.push("Email replies require EMAIL_ENABLED=true.");
    if (!env.CRON_SECRET || env.CRON_SECRET.length < 32) issues.push("Email replies require a private CRON_SECRET of at least 32 characters.");
    if (!env.EMAIL_IMAP_USER && !env.GMAIL_USER) issues.push("Email replies require a mailbox user.");
    if (!env.EMAIL_IMAP_PASSWORD && !env.GMAIL_APP_PASSWORD) issues.push("Email replies require a mailbox password.");
  }
  for (const key of Object.keys(env)) if (/^NEXT_PUBLIC_.*(PASSWORD|SECRET|PEPPER|SERVICE_ACCOUNT|PRIVATE_KEY|ADMIN_ACCOUNTS)/i.test(key)) issues.push(`${key} exposes server credentials to the browser; remove it.`);
  // Vercel may not supply system URLs while next.config and route modules load.
  // Validate provided URLs here; require an origin only when generating an email link.
  const hasOrigin = ["APP_BASE_URL", "VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL", "NEXT_PUBLIC_VERCEL_URL", "NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL"].some(key => env[key]?.trim());
  if (hasOrigin) {
    try { appOrigin({ ...env, VERCEL: "1" }); } catch { issues.push("Use APP_BASE_URL with a public HTTPS origin, or expose Vercel system URLs."); }
  }
  return issues;
}
export function assertDeploymentEnvironment(env: Env = process.env) {
  if (!["1", "true"].includes(env.VERCEL || "")) return;
  const issues = deploymentEnvironmentIssues(env);
  if (issues.length) throw Error("Deployment environment is not ready:\n" + issues.map(issue => "- " + issue).join("\n"));
}
