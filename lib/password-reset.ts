import { appOrigin } from "./app-origin";
import "server-only";
import { isOwnerEmail } from "./team-policy";
import { adminAuth } from "./admin";
import { sendEmail } from "./email";
import { emailTemplate } from "./email-template";

export const resetConfirmation = "If an account uses this email address, we will send a password reset link. Check your inbox and spam folder.";

export async function requestPasswordReset(email: string) {
  // Identical public response for missing, disabled and undeliverable accounts.
  // Firebase enforces expiration and single use for the generated action code.
  try {
    if (isOwnerEmail(email)) return;
    if (email.endsWith("@chat.dhaga.invalid")) return;
    const user = await adminAuth.getUserByEmail(email);
    if (user.disabled) return;
    const generated = new URL(await adminAuth.generatePasswordResetLink(email));
    const code = generated.searchParams.get("oobCode");
    if (!code) return;
    const url = new URL("/reset-password", appOrigin());
    url.searchParams.set("oobCode", code);
    await sendEmail({
      to: email,
      subject: "Reset your Dhaga password",
      ...emailTemplate({
        heading: "Choose a new password",
        message: "We received a request to reset your Dhaga password. Use the button below to choose a new one.",
        button: "Reset password",
        url: url.toString(),
        note: "This link expires and can only be used once. If you did not request a password reset, you can ignore this email. Your password will stay the same.",
      }),
    });
  } catch {
    // Never reveal account existence, SMTP responses or reset action codes.
  }
}
