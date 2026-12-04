import { appOrigin } from "./app-origin";
import "server-only";
import { timingSafeEqual, createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { adminAuth, adminDb } from "./admin";
import { ADMIN_EMAIL, isOwnerEmail } from "./team-policy";
import { sendEmail } from "./email";
import { emailTemplate } from "./email-template";

export async function ownerLogin(email: string, password: string) {
  const entries = JSON.parse(process.env.ADMIN_ACCOUNTS_JSON || "[]");
  const configured = entries.find((entry: { email?: string }) => isOwnerEmail(entry.email));
  const hash = (value: string) => createHash("sha256").update(value).digest();
  if (!isOwnerEmail(email) || !configured?.password || !timingSafeEqual(hash(password), hash(configured.password))) throw Error("Access denied. Please check your login details.");
  let account = await adminAuth.getUserByEmail(ADMIN_EMAIL).catch(error => {
    if (error.code === "auth/user-not-found") return null;
    throw error;
  });
  if (!account) account = await adminAuth.createUser({ email: ADMIN_EMAIL, password: randomBytes(48).toString("base64url"), displayName: configured.fullName || "Faheem Siddiqi" });
  if (account.disabled) throw Error("Access denied.");
  await adminDb.doc("staff/" + account.uid).set({ email: ADMIN_EMAIL, role: "admin", active: true, mustChangePassword: false, fullName: configured.fullName || "Faheem Siddiqi", name: configured.name || "Faheem", whatsapp: configured.whatsapp || "", designation: configured.designation || "" }, { merge: true });
  const [previousAdmins, ownerProfiles] = await Promise.all([
    adminDb.collection("staff").where("role", "==", "admin").get(),
    adminDb.collection("staff").where("email", "==", ADMIN_EMAIL).get(),
  ]);
  const batch = adminDb.batch();
  for (const profile of previousAdmins.docs) if (profile.id !== account.uid) batch.update(profile.ref, { role: "doctor" });
  for (const profile of ownerProfiles.docs) if (profile.id !== account.uid) batch.update(profile.ref, { role: "doctor", active: false, duplicateOf: account.uid });
  await batch.commit();
  return adminAuth.createCustomToken(account.uid, { ownerLogin: true });
}

export async function sendTeamInvitation(uid: string) {
  const user = await adminAuth.getUser(uid);
  if (!user.email || isOwnerEmail(user.email) || user.disabled) throw Error("Access denied.");
  const generated = new URL(await adminAuth.generatePasswordResetLink(user.email));
  const code = generated.searchParams.get("oobCode");
  if (!code) throw Error("Please try sending the invitation again.");
  const url = new URL("/reset-password", appOrigin());
  url.searchParams.set("oobCode", code);
  url.searchParams.set("invite", "1");
  const status = await sendEmail({ to: user.email, subject: "You are invited to join the Dhaga care team", ...emailTemplate({ heading: "Join the Dhaga care team", message: "You have been invited to join Dhaga as a care-team member. Choose your private password to sign in.", button: "Set your password", url: url.toString(), note: "This private link expires and can only be used once. If it expires, use Forgot password on the care-team sign-in page." }) });
  await adminDb.doc("staff/" + uid).update({ invitationStatus: status, invitedAt: Date.now() });
  return status;
}

const details = z.object({ email: z.string().trim().pipe(z.email()).transform(value => value.toLowerCase()), name: z.string().trim().min(2).max(80), whatsapp: z.string().regex(/^\+[1-9]\d{7,14}$/), designation: z.string().trim().max(100).default("") });
export async function inviteTeamMember(input: unknown) {
  const data = details.parse(input);
  if (isOwnerEmail(data.email)) throw Error("Access denied.");
  const user = await adminAuth.createUser({ email: data.email, displayName: data.name, password: randomBytes(48).toString("base64url") });
  try {
    await adminDb.doc("staff/" + user.uid).create({ ...data, notificationEmail: data.email, fullName: data.name, role: "doctor", active: true, mustChangePassword: false, createdAt: Date.now(), invitationStatus: "pending" });
  } catch (error) { await adminAuth.deleteUser(user.uid); throw error; }
  let emailNotification = "failed";
  try { emailNotification = await sendTeamInvitation(user.uid); } catch { await adminDb.doc("staff/" + user.uid).update({ invitationStatus: "failed" }); }
  return { id: user.uid, email: data.email, emailNotification };
}
export async function updateTeamMember(uid: string, input: unknown) {
  const data = details.parse(input);
  const ref = adminDb.doc("staff/" + uid);
  const [record, user] = await Promise.all([ref.get(), adminAuth.getUser(uid)]);
  if (!record.exists || isOwnerEmail(user.email) || isOwnerEmail(data.email)) throw Error("Access denied.");
  const changedEmail = user.email?.toLowerCase() !== data.email;
  // Deactivate access while changing identities; a failure leaves the account safely disabled.
  await ref.update({ active: false });
  await adminAuth.updateUser(uid, { email: data.email, displayName: data.name, ...(changedEmail ? { password: randomBytes(48).toString("base64url"), emailVerified: false } : {}) });
  await adminAuth.revokeRefreshTokens(uid);
  await ref.update({ ...data, notificationEmail: data.email, fullName: data.name, role: "doctor", active: record.data()!.active, mustChangePassword: false });
  if (changedEmail && record.data()!.active) {
    let emailNotification = "failed";
    try { emailNotification = await sendTeamInvitation(uid); } catch { await ref.update({ invitationStatus: "failed" }); }
    return { ok: true, emailNotification };
  }
  return { ok: true };
}
export async function deleteTeamMember(uid: string) {
  const ref = adminDb.doc("staff/" + uid), record = await ref.get();
  const user = await adminAuth.getUser(uid).catch(error => { if (error.code === "auth/user-not-found") return null; throw error; });
  if (!record.exists || isOwnerEmail(user?.email) || isOwnerEmail(record.data()?.email)) throw Error("Access denied.");
  await ref.update({ active: false });
  if (user) { await adminAuth.updateUser(uid, { disabled: true }); await adminAuth.revokeRefreshTokens(uid); await adminAuth.deleteUser(uid); }
  await adminDb.recursiveDelete(ref);
}
