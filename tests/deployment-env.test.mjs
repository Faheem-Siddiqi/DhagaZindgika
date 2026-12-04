import { test } from "node:test";
import assert from "node:assert/strict";
import { deploymentEnvironmentIssues, assertDeploymentEnvironment } from "../lib/deployment-env.ts";
import { appOrigin } from "../lib/app-origin.ts";
const valid = {
  VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "dhaga-test.vercel.app",
  NEXT_PUBLIC_USE_EMULATORS: "false", NEXT_PUBLIC_ENABLE_STORAGE: "false", EMAIL_ENABLED: "true", EMAIL_REPLIES_ENABLED: "false", TRUST_PROXY: "true",
  NEXT_PUBLIC_FIREBASE_API_KEY: "test-web-key", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "test-project", FIREBASE_PROJECT_ID: "test-project", NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "test-project.firebaseapp.com", NEXT_PUBLIC_FIREBASE_APP_ID: "test-web-app",
  FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: "test-project", client_email: "test@test-project.iam.gserviceaccount.com", private_key: "test-private-key" }),
  RECOVERY_PEPPER: "a".repeat(48), RATE_LIMIT_SECRET: "b".repeat(48), GMAIL_USER: "sender@gmail.com", GMAIL_APP_PASSWORD: "test-app-password",
  ADMIN_ACCOUNTS_JSON: JSON.stringify([{ email: "faheem_siddiqi@yahoo.com", password: "TestOwnerPassword123!", whatsapp: "+923001234567" }]),
};
test("production uses consistent live config and Vercel origins", () => {
  assert.deepEqual(deploymentEnvironmentIssues(valid), []);
  assert.equal(appOrigin(valid), "https://dhaga-test.vercel.app");
  assert.equal(appOrigin({ ...valid, VERCEL_ENV: "preview", VERCEL_URL: "preview-test.vercel.app" }), "https://preview-test.vercel.app");
  assert.equal(appOrigin({ ...valid, APP_BASE_URL: "https://care.example.com" }), "https://care.example.com");
  assert.equal(appOrigin({}), "http://localhost:3000");
});
test("reject mixed emulators, credentials, insecure links and public secrets", () => {
  for (const patch of [
    { NEXT_PUBLIC_USE_EMULATORS: "true" }, { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" },
    { FIREBASE_PROJECT_ID: "different-project" }, { FIREBASE_SERVICE_ACCOUNT_JSON: "bad-json" },
    { RECOVERY_PEPPER: "local-development-only-change-in-production" }, { RATE_LIMIT_SECRET: valid.RECOVERY_PEPPER },
    { APP_BASE_URL: "http://localhost:3000" }, { APP_BASE_URL: "https://care.example.com/path" }, { GMAIL_APP_PASSWORD: "" },
    { ADMIN_ACCOUNTS_JSON: "[]" }, { NEXT_PUBLIC_ADMIN_PASSWORD: "do-not-leak" },
  ]) assert.ok(deploymentEnvironmentIssues({ ...valid, ...patch }).length > 0, Object.keys(patch).join(","));
  const error = deploymentEnvironmentIssues({ ...valid, NEXT_PUBLIC_ADMIN_PASSWORD: "do-not-leak" }).join(" ");
  assert.ok(!error.includes("do-not-leak"));
  assert.throws(() => assertDeploymentEnvironment({ ...valid, NEXT_PUBLIC_USE_EMULATORS: "true" }), /Deployment environment is not ready/);
  assert.doesNotThrow(() => assertDeploymentEnvironment({ NEXT_PUBLIC_USE_EMULATORS: "true" }));
});

test("module initialization permits missing build-stage domains but email links still require a real origin", () => {
  const missing = { ...valid, VERCEL_PROJECT_PRODUCTION_URL: "", VERCEL_URL: "", APP_BASE_URL: "" };
  assert.deepEqual(deploymentEnvironmentIssues(missing), []);
  assert.doesNotThrow(() => assertDeploymentEnvironment(missing));
  assert.throws(() => appOrigin(missing), /Configure APP_BASE_URL/);
  assert.equal(appOrigin({ ...missing, VERCEL_URL: "runtime.vercel.app" }), "https://runtime.vercel.app");
  assert.equal(appOrigin({ ...valid, VERCEL_ENV: "preview" }), "https://dhaga-test.vercel.app");
  assert.equal(appOrigin({ ...missing, VERCEL_BRANCH_URL: "branch.vercel.app" }), "https://branch.vercel.app");
  assert.equal(appOrigin({ ...missing, NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL: "canonical.vercel.app" }), "https://canonical.vercel.app");
  assert.ok(deploymentEnvironmentIssues({ ...missing, APP_BASE_URL: "http://localhost:3000" }).length);
});
