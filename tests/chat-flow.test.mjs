import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithCustomToken } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, collection, query, orderBy, limit, doc, onSnapshot } from "firebase/firestore";
import nodemailer from "nodemailer";
import { sessionIsValid, sessionExpiresAt, SESSION_MILLISECONDS } from "../lib/session-policy.ts";

test("session expires exactly two hours after authentication", () => {
  const time = Math.floor(Date.now()/1000);
  assert.equal(sessionExpiresAt(time), time * 1000 + SESSION_MILLISECONDS);
  assert.equal(sessionIsValid(time, time * 1000 + SESSION_MILLISECONDS - 1), true);
  assert.equal(sessionIsValid(time, time * 1000 + SESSION_MILLISECONDS), false);
  assert.equal(sessionIsValid(undefined), false);
});

test("accept without remarks, live messages both ways, seen receipts, reminders and expired sessions", async () => {
  assert.equal(process.env.NEXT_PUBLIC_USE_EMULATORS, "true");
  const { adminAuth, adminDb } = await import("../lib/admin.ts");
  const { deliverChatReminder } = await import("../lib/chat-reminders.ts");
  const { Timestamp } = await import("firebase-admin/firestore");
  const suffix = randomUUID(), apps = [], users = [], refs = [], listeners = [];
  const base = process.env.TEST_BASE_URL || "http://localhost:3000";
  const original = nodemailer.createTransport, sent = [];
  const env = { EMAIL_ENABLED: process.env.EMAIL_ENABLED, GMAIL_USER: process.env.GMAIL_USER, GMAIL_APP_PASSWORD: process.env.GMAIL_APP_PASSWORD };
  async function client(uid) {
    const app = initializeApp({ projectId: "demo-dhaga", apiKey: "demo-key" }, randomUUID()); apps.push(app);
    const auth = getAuth(app); connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    await signInWithCustomToken(auth, await adminAuth.createCustomToken(uid));
    const db = getFirestore(app); connectFirestoreEmulator(db, "127.0.0.1", 8080);
    return { auth, db };
  }
  async function call(type, data, auth) {
    const token = typeof auth === "string" ? auth : auth ? await auth.currentUser.getIdToken() : undefined;
    const result = await fetch(base + "/api/action", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ type, ...data }) });
    return { status: result.status, ...await result.json() };
  }
  function watch(target, predicate) {
    let stop;
    const promise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { stop?.(); reject(Error("Live update timed out")); }, 12000);
      stop = onSnapshot(target, snapshot => { if (predicate(snapshot)) { clearTimeout(timeout); stop(); resolve(snapshot); } }, error => { clearTimeout(timeout); reject(error); });
    });
    listeners.push(() => stop?.()); return promise;
  }
  try {
    for (const prefix of ["doctor", "guest", "other"]) { const user = await adminAuth.createUser({ email: `${prefix}-${suffix}@example.com`, password: "TestPassword123!" }); users.push(user); }
    const [doctor, guest, other] = users;
    await adminDb.doc("staff/" + doctor.uid).set({ role: "doctor", active: true, mustChangePassword: false, fullName: "Chat QA", email: doctor.email });
    await adminDb.doc("staff/" + other.uid).set({ role: "doctor", active: true, mustChangePassword: false, fullName: "Other QA", email: other.email });
    const chat = adminDb.collection("conversations").doc(); refs.push(chat);
    await chat.set({ status: "pending", guestId: guest.uid, doctorId: doctor.uid, participantIds: [doctor.uid], guestUnread: 0, doctorUnread: 0, remarks: "", queueKey: "chat-test-" + suffix, updatedAt: Timestamp.now(), createdAt: Timestamp.now() });
    const staff = await client(doctor.uid), visitor = await client(guest.uid), stranger = await client(other.uid);
    assert.notEqual((await call("status", { id: chat.id, status: "accepted" })).status, 200);
    assert.equal((await call("status", { id: chat.id, status: "accepted" }, stranger.auth)).status, 400);
    assert.equal((await call("status", { id: chat.id, status: "declined", remarks: "" }, staff.auth)).status, 400);
    assert.equal((await call("status", { id: chat.id, status: "accepted" }, staff.auth)).status, 200);
    assert.equal((await chat.get()).data().remarks, "");
    const received = watch(query(collection(visitor.db, "conversations", chat.id, "messages"), orderBy("createdAt", "desc"), limit(50)), snap => snap.docs.some(message => message.data().text === "Hello from care team"));
    assert.equal((await call("message", { id: chat.id, kind: "text", text: "Hello from care team" }, staff.auth)).status, 200);
    const receivedSnapshot = await received;
    const staffMessage = receivedSnapshot.docs.find(message => message.data().text === "Hello from care team");
    const seen = watch(doc(staff.db, "conversations", chat.id), snap => !!snap.data()?.guestReadAt);
    assert.equal((await call("read", { id: chat.id, messageId: staffMessage.id }, visitor.auth)).status, 200);
    assert.equal((await seen).data().guestUnread, 0);
    const replied = watch(query(collection(staff.db, "conversations", chat.id, "messages"), orderBy("createdAt", "desc"), limit(50)), snap => snap.docs.some(message => message.data().text === "Hello from employee"));
    assert.equal((await call("message", { id: chat.id, kind: "text", text: "Hello from employee" }, visitor.auth)).status, 200);
    await replied;
    // Reading an older snapshot must not clear a newer incoming message.
    await call("read", { id: chat.id, messageId: staffMessage.id }, staff.auth);
    assert.equal((await chat.get()).data().doctorUnread, 1);
    process.env.EMAIL_ENABLED = "true"; process.env.GMAIL_USER = "sender@gmail.com"; process.env.GMAIL_APP_PASSWORD = "test-only";
    nodemailer.createTransport = () => ({ sendMail: async mail => { sent.push(mail); return { accepted: [mail.to], rejected: [] }; }, close() {} });
    assert.equal(await deliverChatReminder(chat.id, doctor.uid), "skipped");
    assert.equal((await call("privateAlerts", { id: chat.id, enabled: true }, visitor.auth)).status, 400);
    assert.equal((await call("privateAlerts", { id: chat.id, enabled: true }, staff.auth)).status, 200);
    assert.equal(await deliverChatReminder(chat.id, doctor.uid), "sent");
    assert.equal(sent.length, 1); assert.equal(sent[0].to, doctor.email); assert.ok(!sent[0].text.includes("Hello from employee"));
    assert.equal((await call("privateAlerts", { id: chat.id, enabled: false }, staff.auth)).status, 200);
    assert.equal(await deliverChatReminder(chat.id, doctor.uid), "skipped"); assert.equal(sent.length, 1);
    assert.equal((await call("presence", { id: chat.id, online: true }, staff.auth)).status, 200);
    assert.ok((await chat.get()).data().doctorPresenceAt);
    await call("presence", { id: chat.id, online: false }, staff.auth);
    assert.equal((await chat.get()).data().doctorPresenceAt, undefined);
    const token = await staff.auth.currentUser.getIdToken(), parts = token.split(".");
    const claims = JSON.parse(Buffer.from(parts[1], "base64url")); claims.auth_time = Math.floor(Date.now()/1000)-7201;
    const expired = parts[0] + "." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".";
    const denied = await call("message", { id: chat.id, kind: "text", text: "Expired message" }, expired);
    assert.equal(denied.status, 401); assert.equal(denied.sessionExpired, true);
  } finally {
    listeners.forEach(stop => stop());
    nodemailer.createTransport = original;
    for (const [key, value] of Object.entries(env)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    await Promise.all(apps.map(app => deleteApp(app)));
    for (const ref of refs) await adminDb.recursiveDelete(ref);
    await adminDb.doc("queueCounters/chat-test-" + suffix).delete();
    for (const user of users) { await adminDb.doc("staff/" + user.uid).delete(); await adminAuth.deleteUser(user.uid); }
    await adminDb.terminate();
  }
});
