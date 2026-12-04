import { writeFileSync, mkdirSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
if (!process.argv.includes("--apply")) throw Error("Use --apply to deploy the current Firebase rules and indexes.");
const project = process.env.FIREBASE_PROJECT_ID;
const credentials = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "null");
if (!project || project.startsWith("demo-") || credentials?.project_id !== project) throw Error("A matching live project and credential are required.");
const directory = resolve(".firebase"); mkdirSync(directory, { recursive: true });
const path = resolve(directory, `.deploy-${randomUUID()}.json`);
try {
  writeFileSync(path, JSON.stringify(credentials), { mode: 0o600, flag: "wx" });
  const env = { ...process.env, GOOGLE_APPLICATION_CREDENTIALS: path };
  for (const key of ["FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST", "FIREBASE_STORAGE_EMULATOR_HOST"]) delete env[key];
  const result = spawnSync(process.execPath, ["node_modules/firebase-tools/lib/bin/firebase.js", "deploy", "--project", project, "--only", "firestore:rules,firestore:indexes", "--non-interactive"], { env, stdio: "inherit" });
  if (result.error) throw Error("Firebase CLI could not start.");
  process.exitCode = result.status || 0;
} finally { unlinkSync(path); }
