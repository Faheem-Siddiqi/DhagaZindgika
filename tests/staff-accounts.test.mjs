import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";

test("care-team invitations, password recovery, identity changes and deletion", async () => {
  assert.equal(process.env.NEXT_PUBLIC_USE_EMULATORS, "true", "Run only against emulators");
  const { adminAuth, adminDb } = await import("../lib/admin.ts");
  const { inviteTeamMember, updateTeamMember, deleteTeamMember, ownerLogin } = await import("../lib/staff-accounts.ts");
  const { requestPasswordReset } = await import("../lib/password-reset.ts");
  const { careDirectory } = await import("../lib/care-team.ts");
  const suffix = randomUUID(), email = `invite-${suffix}@example.com`, changedEmail = `changed-${suffix}@example.com`;
  const sent = [], original = nodemailer.createTransport;
  const env = { EMAIL_ENABLED: process.env.EMAIL_ENABLED, GMAIL_USER: process.env.GMAIL_USER, GMAIL_APP_PASSWORD: process.env.GMAIL_APP_PASSWORD };
  process.env.EMAIL_ENABLED = "true"; process.env.GMAIL_USER = "sender@gmail.com"; process.env.GMAIL_APP_PASSWORD = "test-only";
  nodemailer.createTransport = () => ({ sendMail: async mail => { sent.push(mail); return { accepted: [mail.to], rejected: [] }; }, close() {} });
  let id, duplicateOwnerId;
  const duplicateRef = adminDb.doc("staff/duplicate-owner-before-" + suffix);
  async function identity(path, data) {
    const result = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/${path}?key=demo-key`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    return { status: result.status, ...await result.json() };
  }
  function setupCode(mail) { return new URL(mail.text.match(/https?:\/\/[^\s]+oobCode[^\s]+/)[0]).searchParams.get("oobCode"); }
  try {
    await assert.rejects(ownerLogin("other@example.com", "WrongPassword123!"), /Access denied/);
    await assert.rejects(ownerLogin("faheem_siddiqi@yahoo.com", "WrongPassword123!"), /Access denied/);
    await assert.rejects(inviteTeamMember({ name: "Blocked", email: "faheem_siddiqi@yahoo.com", whatsapp: "+923001234567" }), /Access denied/);
    const base = process.env.TEST_BASE_URL || "http://localhost:3000";
    async function call(type, data = {}, token) {
      const response = await fetch(base + "/api/action", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ type, ...data }) });
      return { status: response.status, ...await response.json() };
    }
    const configured = JSON.parse(process.env.ADMIN_ACCOUNTS_JSON).find(account => account.email === "faheem_siddiqi@yahoo.com");
    await duplicateRef.set({ email: configured.email, fullName: "Faheem Siddiqi", role: "doctor", active: true, mustChangePassword: false });
    assert.equal((await careDirectory()).filter(person => person.fullName === "Faheem Siddiqi").length, 1);
    const owner = await call("ownerLogin", { email: configured.email, password: configured.password });
    assert.equal(owner.status, 200);
    assert.equal((await duplicateRef.get()).data().active, false);
    const session = await identity("accounts:signInWithCustomToken", { token: owner.token, returnSecureToken: true });
    assert.equal(session.status, 200);
    duplicateOwnerId = `duplicate-owner-${suffix}`;
    await adminDb.doc("staff/" + duplicateOwnerId).set({ role: "doctor", email: configured.email, fullName: "Duplicate owner", active: true });
    const listed = await call("listDoctors", {}, session.idToken);
    assert.equal(listed.status, 200);
    const owners = listed.doctors.filter(person => person.email.toLowerCase() === configured.email);
    assert.equal(owners.length, 1);
    assert.equal(owners[0].id, (await adminAuth.getUserByEmail(configured.email)).uid);
    assert.equal((await call("passwordChanged", { password: "ShouldBeRejected123!" }, session.idToken)).status, 400);
    const directOwner = await identity("accounts:signInWithCustomToken", { token: await adminAuth.createCustomToken((await adminAuth.getUserByEmail(configured.email)).uid), returnSecureToken: true });
    assert.equal((await call("listDoctors", {}, directOwner.idToken)).status, 400);
    const result = await inviteTeamMember({ name: "Invitation QA", email, whatsapp: "+923001234567", designation: "Counsellor", role: "admin" });
    id = result.id;
    assert.equal(result.emailNotification, "sent"); assert.equal(result.password, undefined); assert.equal(sent.length, 1);
    const profile = (await adminDb.doc("staff/" + id).get()).data();
    assert.equal(profile.role, "doctor"); assert.equal(profile.mustChangePassword, false); assert.equal(profile.password, undefined); assert.equal(profile.passwordHash, undefined);
    assert.ok((await careDirectory()).some(person => person.id === id && person.fullName === "Invitation QA"));
    // A legacy role=admin profile still cannot invite or manage care-team accounts.
    await adminDb.doc("staff/" + id).update({ role: "admin" });
    const memberSession = await identity("accounts:signInWithCustomToken", { token: await adminAuth.createCustomToken(id), returnSecureToken: true });
    for (const type of ["listDoctors", "createDoctor", "manageDoctor"]) assert.equal((await call(type, { doctorId: id, ...{ name: "Blocked", email: "blocked@example.com", whatsapp: "+923001234567" } }, memberSession.idToken)).status, 400);
    await adminDb.doc("staff/" + id).update({ role: "doctor" });
    const code = setupCode(sent[0]);
    assert.equal((await identity("accounts:resetPassword", { oobCode: code, newPassword: "MemberPassword123!" })).status, 200);
    assert.notEqual((await identity("accounts:resetPassword", { oobCode: code, newPassword: "ReplayPassword123!" })).status, 200);
    assert.equal((await identity("accounts:signInWithPassword", { email, password: "MemberPassword123!", returnSecureToken: true })).status, 200);
    await requestPasswordReset("faheem_siddiqi@yahoo.com"); assert.equal(sent.length, 1);
    await requestPasswordReset(email); assert.equal(sent.length, 2);
    const updated = await updateTeamMember(id, { name: "Edited name", email: changedEmail, whatsapp: "+923001234568", designation: "Therapist" });
    assert.equal(updated.emailNotification, "sent"); assert.equal(sent.at(-1).to, changedEmail);
    assert.equal((await adminAuth.getUser(id)).email, changedEmail);
    assert.notEqual((await identity("accounts:signInWithPassword", { email: changedEmail, password: "MemberPassword123!", returnSecureToken: true })).status, 200);
    const updatedProfile = (await adminDb.doc("staff/" + id).get()).data(); assert.equal(updatedProfile.fullName, "Edited name"); assert.equal(updatedProfile.notificationEmail, changedEmail);
    await assert.rejects(updateTeamMember(id, { name: "Blocked", email: "faheem_siddiqi@yahoo.com", whatsapp: "+923001234567" }), /Access denied/);
    await deleteTeamMember(id); assert.equal((await adminDb.doc("staff/" + id).get()).exists, false);
    await assert.rejects(adminAuth.getUser(id), error => error.code === "auth/user-not-found"); id = null;
  } finally {
    await duplicateRef.delete();
    nodemailer.createTransport = original;
    for (const [key, value] of Object.entries(env)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    if (id) { await adminDb.recursiveDelete(adminDb.doc("staff/" + id)); await adminAuth.deleteUser(id).catch(() => {}); }
    if (duplicateOwnerId) await adminDb.recursiveDelete(adminDb.doc("staff/" + duplicateOwnerId));
    await adminDb.terminate();
  }
});
