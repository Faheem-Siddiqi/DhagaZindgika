import { verifyEmailConnection } from "../lib/email.ts";

const status = await verifyEmailConnection();
console.log(`Email SMTP check: ${status}`);
if (status === "unavailable") {
  console.log("Set EMAIL_ENABLED=true, GMAIL_USER and GMAIL_APP_PASSWORD in .env.local.");
}
if (status === "failed") {
  console.log("SMTP verification failed. Check Gmail App Password, account settings and network connectivity.");
}
if (status !== "ready") process.exitCode = 1;
