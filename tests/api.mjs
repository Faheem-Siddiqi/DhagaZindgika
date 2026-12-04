import {
  initializeApp as initClient,
  deleteApp as deleteClient,
} from "firebase/app";
import {
  getAuth as getClientAuth,
  connectAuthEmulator,
  signInWithCustomToken,
} from "firebase/auth";
import {
  getStorage,
  connectStorageEmulator,
  ref,
  uploadBytes,
} from "firebase/storage";
import {
  getFirestore as getClientDb,
  connectFirestoreEmulator,
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  doc,
  getDoc,
  getDocs,
} from "firebase/firestore";
import { randomUUID } from "node:crypto";
import { initializeApp } from "firebase-admin/app";

import { getAuth } from "firebase-admin/auth";

import { getFirestore } from "firebase-admin/firestore";

import assert from "node:assert/strict";

initializeApp({ projectId: "demo-dhaga" });

const auth = getAuth(),
  db = getFirestore(),
  base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000";

async function identity(path, data) {
  const r = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/" +
      path +
      "?key=demo-key",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    },
  );
  const j = await r.json();
  assert.ok(r.ok, JSON.stringify(j));
  return j;
}

async function call(type, data = {}, token) {
  const r = await fetch(base + "/api/action", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify({ type, ...data }),
  });
  return { status: r.status, ...(await r.json()) };
}

const suffix = Date.now(),
  doctor = await auth.createUser({
    email: `doctor${suffix}@test.local`,
    password: "Temporary123!",
  });

await db.doc("staff/" + doctor.uid).set({
  role: "doctor",
  name: "Test Doctor",
  active: true,
  mustChangePassword: true,
  createdAt: Date.now(),
});

let d = await identity("accounts:signInWithPassword", {
  email: doctor.email,
  password: "Temporary123!",
  returnSecureToken: true,
});

assert.equal((await call("push", { token: "fake" }, d.idToken)).status, 400);

assert.equal(
  (await call("passwordChanged", { password: "NewPassword123!" }, d.idToken))
    .status,
  200,
);

d = await identity("accounts:signInWithPassword", {
  email: doctor.email,
  password: "NewPassword123!",
  returnSecureToken: true,
});

const guest = await identity("accounts:signUp", { returnSecureToken: true });

const c = await call(
  "create",
  {
    text: "I would like some support.",
    voice: false,
    employeeCode: "EMP-101",
    whatsapp: "+923001234567",
    recipientId: "team",
  },
  guest.idToken,
);
assert.equal(c.status, 200);
assert.match(c.code, /^[A-Z0-9]{6}$/);
assert.match(c.code, /[A-Z]/);
assert.match(c.code, /[0-9]/);
assert.equal(c.ticketNumber, undefined);

const outsider = await identity("accounts:signUp", { returnSecureToken: true });
assert.equal(
  (
    await call(
      "message",
      { id: c.id, kind: "text", text: "intrusion" },
      outsider.idToken,
    )
  ).status,
  400,
);

assert.equal(
  (
    await call(
      "message",
      { id: c.id, kind: "text", text: "too early" },
      guest.idToken,
    )
  ).status,
  400,
);

const duplicatePending = await call(
  "create",
  {
    employeeCode: "EMP-101",
    whatsapp: "+923009876543",
    recipientId: "team",
    text: "Duplicate pending request",
  },
  outsider.idToken,
);
assert.equal(duplicatePending.status, 400);
assert.match(duplicatePending.error, /existing request/);
const guestApp = initClient(
  { projectId: "demo-dhaga", apiKey: "demo-key" },
  "text-guest",
);
const ga = getClientAuth(guestApp);
connectAuthEmulator(ga, "http://127.0.0.1:9099", { disableWarnings: true });
await signInWithCustomToken(ga, await auth.createCustomToken(guest.localId));
const gd = getClientDb(guestApp);
connectFirestoreEmulator(gd, "127.0.0.1", 8080);
const doctorApp = initClient(
  { projectId: "demo-dhaga", apiKey: "demo-key" },
  "text-doctor",
);
const da = getClientAuth(doctorApp);
connectAuthEmulator(da, "http://127.0.0.1:9099", { disableWarnings: true });
await signInWithCustomToken(da, await auth.createCustomToken(doctor.uid));
const dd = getClientDb(doctorApp);
connectFirestoreEmulator(dd, "127.0.0.1", 8080);
function waitFor(target, predicate) {
  let off;
  let done = false;
  const promise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off?.();
      reject(Error("Real-time update timed out"));
    }, 12000);
    off = onSnapshot(
      target,
      (snap) => {
        if (predicate(snap)) {
          done = true;
          clearTimeout(timer);
          off?.();
          resolve(snap);
        }
      },
      reject,
    );
  });
  return {
    promise,
    stop: () => {
      if (!done) off?.();
    },
  };
}
const requestNotice = waitFor(
  query(
    collection(dd, "conversations"),
    where("participantIds", "array-contains", doctor.uid),
    orderBy("updatedAt", "desc"),
    limit(50),
  ),
  (snap) => snap.docs.some((d) => d.id === c.id && d.data().doctorUnread > 0),
);
await requestNotice.promise;
const acceptedNotice = waitFor(
  doc(gd, "conversations", c.id),
  (snap) => snap.data()?.status === "accepted",
);
const messageNotice = waitFor(
  query(
    collection(gd, "conversations", c.id, "messages"),
    orderBy("createdAt", "desc"),
    limit(50),
  ),
  (snap) => snap.docs.some((d) => d.data().text === "I am listening"),
);
const acceptance = await call(
  "status",
  { id: c.id, status: "accepted", remarks: "Accepted for a private chat." },
  d.idToken,
);
assert.equal(acceptance.status, 200);
assert.ok(
  acceptance.guestCredentials,
  "Acceptance must provision Firebase guest login",
);
const login = acceptance.guestCredentials;
assert.match(login.username, /^dhaga-[a-f0-9]{16}$/);
assert.equal(new URL(login.url).pathname, "/chat-login");
assert.ok(!("whatsappUrl" in login));
const guestLogin = await identity("accounts:signInWithPassword", {
  email: login.username + "@chat.dhaga.invalid",
  password: login.password,
  returnSecureToken: true,
});
assert.equal(guestLogin.localId, guest.localId);
guest.idToken = guestLogin.idToken;
const persisted = (await db.doc("conversations/" + c.id).get()).data();
assert.ok(!JSON.stringify(persisted).includes(login.password));

assert.equal(
  (
    await call(
      "message",
      { id: c.id, kind: "text", text: "Hello" },
      guest.idToken,
    )
  ).status,
  200,
);

assert.equal(
  (
    await call(
      "message",
      { id: c.id, kind: "text", text: "I am listening" },
      d.idToken,
    )
  ).status,
  200,
);

assert.equal(
  (
    await call(
      "create",
      {
        employeeCode: "EMP-101",
        whatsapp: "+923009876543",
        text: "Duplicate accepted chat",
      },
      outsider.idToken,
    )
  ).status,
  400,
);
assert.equal(
  (await call("issueGuestCredentials", { id: c.id }, guest.idToken)).status,
  400,
);
if (process.env.NEXT_PUBLIC_ENABLE_STORAGE === "true") {
  const client = initClient({
    projectId: "demo-dhaga",
    apiKey: "demo-key",
    storageBucket: "demo-dhaga.appspot.com",
  });
  const clientAuth = getClientAuth(client);
  connectAuthEmulator(clientAuth, "http://127.0.0.1:9099", {
    disableWarnings: true,
  });
  await signInWithCustomToken(
    clientAuth,
    await auth.createCustomToken(guest.localId),
  );
  const storage = getStorage(client);
  connectStorageEmulator(storage, "127.0.0.1", 9199);
  const file = randomUUID();
  assert.equal(
    (await call("upload", { id: c.id, file }, guest.idToken)).status,
    200,
  );
  const path = `voices/${c.id}/${guest.localId}/${file}.webm`;
  await uploadBytes(ref(storage, path), new Uint8Array([1, 2, 3]), {
    contentType: "audio/webm",
  });
  assert.equal(
    (await call("message", { id: c.id, kind: "voice", path }, guest.idToken))
      .status,
    200,
  );
  await deleteClient(client);
} else {
  assert.equal(
    (await call("upload", { id: c.id, file: randomUUID() }, guest.idToken))
      .status,
    403,
  );
  assert.equal(
    (
      await call(
        "message",
        { id: c.id, kind: "voice", path: "voices/fake.webm" },
        guest.idToken,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        "create",
        { text: "Voice bypass", voice: true },
        outsider.idToken,
      )
    ).status,
    403,
  );
}
await acceptedNotice.promise;
await messageNotice.promise;
assert.equal(
  (
    await getDocs(
      query(
        collection(gd, "conversations", c.id, "messages"),
        orderBy("createdAt", "desc"),
        limit(50),
      ),
    )
  ).size,
  process.env.NEXT_PUBLIC_ENABLE_STORAGE === "true" ? 4 : 3,
);
await assert.rejects(getDoc(doc(gd, "staff", doctor.uid)));
assert.equal((await call("session", {}, guest.idToken)).id, c.id);
assert.equal((await call("queue", { id: c.id }, guest.idToken)).status, 200);
assert.equal(
  (
    await call("recover", {
      code: c.code,
      employeeCode: "WRONG",
      whatsapp: "+923001234567",
    })
  ).status,
  400,
);
assert.equal(
  (
    await call("recover", {
      code: c.code,
      employeeCode: "EMP-101",
      whatsapp: "+923009999999",
    })
  ).status,
  400,
);
const recovered = await call("recover", {
  code: c.code,
  employeeCode: "EMP-101",
  whatsapp: "+923001234567",
});
assert.equal(recovered.id, c.id);
assert.ok(recovered.token);

const resumed = await identity("accounts:signInWithCustomToken", {
  token: recovered.token,
  returnSecureToken: true,
});
assert.equal(
  JSON.parse(Buffer.from(resumed.idToken.split(".")[1], "base64url").toString())
    .sub,
  guest.localId,
);

assert.equal(
  (
    await call(
      "status",
      { id: c.id, status: "completed", remarks: "Follow-up discussed." },
      d.idToken,
    )
  ).status,
  200,
);

assert.equal(
  (
    await call(
      "message",
      { id: c.id, kind: "text", text: "closed" },
      guest.idToken,
    )
  ).status,
  400,
);

const admin1 = await auth.createUser({
    email: `admin-a-${suffix}@test.local`,
    password: "TestAdmin123!",
  }),
  admin2 = await auth.createUser({
    email: `admin-b-${suffix}@test.local`,
    password: "TestAdmin123!",
  });
for (const [user, fullName] of [
  [admin1, "Admin One"],
  [admin2, "Admin Two"],
])
  await db.doc("staff/" + user.uid).set({
    role: "admin",
    name: fullName,
    fullName,
    active: true,
    mustChangePassword: false,
    whatsapp: "+923075011252",
  });
const a1 = await identity("accounts:signInWithPassword", {
    email: admin1.email,
    password: "TestAdmin123!",
    returnSecureToken: true,
  }),
  a2 = await identity("accounts:signInWithPassword", {
    email: admin2.email,
    password: "TestAdmin123!",
    returnSecureToken: true,
  });
const g2 = await identity("accounts:signUp", { returnSecureToken: true });
const shared = await call(
  "create",
  {
    employeeCode: "EMP-202",
    whatsapp: "+923001234568",
    recipientId: "team",
    text: "Shared request",
    voice: false,
  },
  g2.idToken,
);
assert.equal(shared.status, 200);
assert.ok(["sent", "unavailable", "failed"].includes(shared.emailNotification));
assert.ok(!("whatsappNotifications" in shared));
const claims = await Promise.all([
  call(
    "status",
    { id: shared.id, status: "accepted", remarks: "Accepted by first admin" },
    a1.idToken,
  ),
  call(
    "status",
    { id: shared.id, status: "accepted", remarks: "Accepted by second admin" },
    a2.idToken,
  ),
]);
assert.equal(claims.filter((r) => r.status === 200).length, 1);
const owner = (await db.doc("conversations/" + shared.id).get()).data();
assert.equal(owner.participantIds.length, 1);
const winner = owner.doctorId === admin1.uid ? a1 : a2,
  loser = owner.doctorId === admin1.uid ? a2 : a1;
assert.equal(
  (
    await call(
      "message",
      { id: shared.id, kind: "text", text: "Private admin reply" },
      winner.idToken,
    )
  ).status,
  200,
);
assert.equal(
  (
    await call(
      "message",
      { id: shared.id, kind: "text", text: "Other admin cannot read/write" },
      loser.idToken,
    )
  ).status,
  400,
);
const g3 = await identity("accounts:signUp", { returnSecureToken: true }),
  direct = await call(
    "create",
    {
      employeeCode: "EMP-303",
      whatsapp: "+923001234569",
      recipientId: admin1.uid,
      text: "Direct request",
    },
    g3.idToken,
  );
assert.equal(direct.status, 200);
assert.equal(
  (
    await call(
      "status",
      { id: direct.id, status: "declined", remarks: "Cannot help right now" },
      a2.idToken,
    )
  ).status,
  400,
);
assert.equal(
  (
    await call(
      "status",
      { id: direct.id, status: "declined", remarks: "" },
      a1.idToken,
    )
  ).status,
  400,
);
assert.equal(
  (
    await call(
      "status",
      {
        id: direct.id,
        status: "declined",
        remarks: "Please contact another provider",
      },
      a1.idToken,
    )
  ).status,
  200,
);
const lockGuest1 = await identity("accounts:signUp", {
    returnSecureToken: true,
  }),
  lockGuest2 = await identity("accounts:signUp", { returnSecureToken: true });
const locked = await Promise.all(
  [lockGuest1, lockGuest2].map((g) =>
    call(
      "create",
      {
        employeeCode: "EMP-LOCK",
        whatsapp: "+923001111111",
        recipientId: admin1.uid,
        text: "One active employee request",
      },
      g.idToken,
    ),
  ),
);
assert.equal(locked.filter((r) => r.status === 200).length, 1);
const held = locked.find((r) => r.status === 200);
assert.equal(
  (
    await call(
      "status",
      { id: held.id, status: "declined", remarks: "Closing the lock test" },
      a1.idToken,
    )
  ).status,
  200,
);
const unused = locked[0].status === 200 ? lockGuest2 : lockGuest1;
assert.equal(
  (
    await call(
      "create",
      {
        employeeCode: "EMP-LOCK",
        whatsapp: "+923001111111",
        recipientId: admin1.uid,
        text: "New request after closure",
      },
      unused.idToken,
    )
  ).status,
  200,
);
for (let i = 0; i < 2; i++) await call("recover", { code: "00000000" });

assert.match(
  (
    await call("recover", {
      code: c.code,
      employeeCode: "EMP-101",
      whatsapp: "+923001234567",
    })
  ).error,
  /Too many/,
);

requestNotice.stop();
acceptedNotice.stop();
messageNotice.stop();
await deleteClient(guestApp);
await deleteClient(doctorApp);
await db.terminate();
console.log(
  "PASS: anonymous request, staff password gate, access control, lifecycle, Firebase guest login, employee locking, private messages, recovery and recovery rate limit.",
);
