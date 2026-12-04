import { deploymentEnvironmentIssues } from "../lib/deployment-env.ts";
// Use Node's --env-file argument to select the exact file; values are never printed.
const issues = deploymentEnvironmentIssues({ ...process.env, VERCEL: "1", VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL || "deployment-url.vercel.app" });
if (issues.length) { console.error(issues.map(issue => "BLOCKED: " + issue).join("\n")); process.exitCode = 1; }
else console.log("PASS: hosted environment configuration is consistent. Firebase provider settings, deployed rules and delivery still require verification.");
