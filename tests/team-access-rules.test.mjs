import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc } from "firebase/firestore";

test("owner requires environment-authenticated session and inactive members lose chat access", async () => {
  const env = await initializeTestEnvironment({ projectId: "demo-team-policy-tests", firestore: { host: "127.0.0.1", port: 8080, rules: await readFile("firestore.rules", "utf8") } });
  try {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), "staff/owner"), { role: "admin", active: true, mustChangePassword: false });
      await setDoc(doc(ctx.firestore(), "staff/member"), { role: "doctor", active: true, mustChangePassword: false });
      await setDoc(doc(ctx.firestore(), "conversations/chat"), { guestId: "guest", doctorId: "owner", participantIds: ["owner", "member"] });
    });
    const passwordOwner = env.authenticatedContext("owner", { auth_time: Math.floor(Date.now()/1000), email: "faheem_siddiqi@yahoo.com", firebase: { sign_in_provider: "password" } });
    await assertFails(getDoc(doc(passwordOwner.firestore(), "conversations/chat")));
    const customOwner = env.authenticatedContext("owner", { auth_time: Math.floor(Date.now()/1000), email: "faheem_siddiqi@yahoo.com", ownerLogin: true, firebase: { sign_in_provider: "custom" } });
    await assertSucceeds(getDoc(doc(customOwner.firestore(), "conversations/chat")));
    const member = env.authenticatedContext("member", { auth_time: Math.floor(Date.now()/1000), email: "member@example.com", firebase: { sign_in_provider: "password" } });
    await assertSucceeds(getDoc(doc(member.firestore(), "conversations/chat")));
    const expired = env.authenticatedContext("member", { email: "member@example.com", auth_time: Math.floor(Date.now() / 1000) - 7201 });
    await assertFails(getDoc(doc(expired.firestore(), "conversations/chat")));
    await assertFails(getDoc(doc(expired.firestore(), "staff/member")));
    await assertFails(setDoc(doc(member.firestore(), "staff/member"), { role: "admin" }));
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "staff/member"), { role: "doctor", active: false, mustChangePassword: false }));
    await assertFails(getDoc(doc(member.firestore(), "conversations/chat")));
  } finally { await env.clearFirestore(); await env.cleanup(); }
});
