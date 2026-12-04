import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";

import { readFile } from "node:fs/promises";

import {
  Timestamp,
  doc,
  setDoc,
  getDoc,
  collection,
  getDocs,
  query,
  where,
  limit,
} from "firebase/firestore";

import { ref, uploadBytes, getBytes } from "firebase/storage";

import { test, after } from "node:test";

const env = await initializeTestEnvironment({
  projectId: "demo-dhaga",
  firestore: { rules: await readFile("firestore.rules", "utf8") },
  storage: { rules: await readFile("storage.rules", "utf8") },
});

after(async () => {
  await env.clearFirestore();
  await env.cleanup();
});

test("private conversations, role gates, immutable client writes and audio isolation", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "staff/doctor"), {
      role: "doctor",
      active: true,
      mustChangePassword: false,
    });
    await setDoc(doc(ctx.firestore(), "staff/admin"), {
      role: "admin",
      active: true,
      mustChangePassword: false,
    });
    await setDoc(doc(ctx.firestore(), "staff/otherDoctor"), {
      role: "doctor",
      active: true,
      mustChangePassword: false,
    });
    await setDoc(doc(ctx.firestore(), "uploads/expired"), {
      uid: "guest",
      conversationId: "one",
      expiresAt: Timestamp.fromMillis(1),
    });
    await setDoc(doc(ctx.firestore(), "staff/locked"), {
      role: "doctor",
      active: true,
      mustChangePassword: true,
    });
    await setDoc(doc(ctx.firestore(), "conversations/one"), {
      guestId: "guest",
      doctorId: "doctor",
      status: "accepted",
    });
    await setDoc(doc(ctx.firestore(), "conversations/two"), {
      guestId: "guest",
      doctorId: "locked",
      status: "pending",
    });
    await setDoc(doc(ctx.firestore(), "recovery/secret"), { uid: "guest" });
    await setDoc(doc(ctx.firestore(), "uploads/test"), {
      uid: "guest",
      conversationId: "one",
      expiresAt: Timestamp.fromMillis(Date.now() + 300000),
    });
  });

  const guest = env.authenticatedContext("guest"),
    stranger = env.authenticatedContext("stranger"),
    doctor = env.authenticatedContext("doctor"),
    locked = env.authenticatedContext("locked");

  await assertFails(
    getDoc(
      doc(env.authenticatedContext("admin").firestore(), "conversations/one"),
    ),
  );
  await assertFails(
    getDoc(
      doc(
        env.authenticatedContext("otherDoctor").firestore(),
        "conversations/one",
      ),
    ),
  );
  await assertFails(
    uploadBytes(
      ref(guest.storage(), "voices/one/guest/expired.webm"),
      new Uint8Array([1]),
      { contentType: "audio/webm" },
    ),
  );
  await assertFails(
    uploadBytes(
      ref(guest.storage(), "voices/one/guest/no-ticket.webm"),
      new Uint8Array([1]),
      { contentType: "audio/webm" },
    ),
  );
  await assertSucceeds(getDoc(doc(guest.firestore(), "conversations/one")));
  await assertSucceeds(getDoc(doc(doctor.firestore(), "conversations/one")));
  await assertFails(getDoc(doc(stranger.firestore(), "conversations/one")));
  await assertFails(getDoc(doc(locked.firestore(), "conversations/two")));
  await assertFails(
    getDoc(doc(env.unauthenticatedContext().firestore(), "conversations/one")),
  );
  await assertFails(getDoc(doc(guest.firestore(), "recovery/secret")));
  await assertFails(
    setDoc(doc(doctor.firestore(), "conversations/one"), {
      status: "completed",
    }),
  );
  await assertFails(
    setDoc(doc(guest.firestore(), "staff/guest"), { role: "admin" }),
  );
  await assertSucceeds(
    getDocs(
      query(
        collection(doctor.firestore(), "conversations"),
        where("doctorId", "==", "doctor"),
        limit(50),
      ),
    ),
  );
  await assertFails(getDocs(collection(doctor.firestore(), "conversations")));
  await assertFails(
    getDocs(
      query(
        collection(doctor.firestore(), "conversations"),
        where("doctorId", "==", "doctor"),
      ),
    ),
  );
  await assertFails(
    getDocs(
      query(
        collection(guest.firestore(), "conversations/one/messages"),
        limit(51),
      ),
    ),
  );

  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "conversations/shared"), {
      guestId: "guest",
      doctorId: null,
      status: "pending",
      participantIds: ["admin", "doctor"],
    });
  });
  const admin = env.authenticatedContext("admin");
  await assertSucceeds(getDoc(doc(admin.firestore(), "conversations/shared")));
  await assertSucceeds(
    getDocs(
      query(
        collection(admin.firestore(), "conversations"),
        where("participantIds", "array-contains", "admin"),
        limit(50),
      ),
    ),
  );
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "conversations/shared"), {
      guestId: "guest",
      doctorId: "doctor",
      status: "accepted",
      participantIds: ["doctor"],
    });
  });
  await assertFails(getDoc(doc(admin.firestore(), "conversations/shared")));
  await assertSucceeds(getDoc(doc(doctor.firestore(), "conversations/shared")));
  const bytes = new Uint8Array([1, 2, 3]),
    path = "voices/one/guest/test.webm";
  await assertSucceeds(
    uploadBytes(ref(guest.storage(), path), bytes, {
      contentType: "audio/webm",
    }),
  );
  await assertSucceeds(getBytes(ref(doctor.storage(), path)));
  await assertFails(getBytes(ref(stranger.storage(), path)));
  await assertFails(
    uploadBytes(
      ref(stranger.storage(), "voices/one/stranger/test.webm"),
      bytes,
      { contentType: "audio/webm" },
    ),
  );
  await assertFails(
    uploadBytes(ref(guest.storage(), "voices/one/guest/bad.webm"), bytes, {
      contentType: "text/html",
    }),
  );
});
