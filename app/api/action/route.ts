import { generateRequestToken } from "@/lib/request-token";
import { queueSnapshot, requestQueueSnapshot } from "@/lib/queue";
import { requestPasswordReset, resetConfirmation } from "@/lib/password-reset";
import { requestCategories } from "@/lib/request-options";
import { issueGuestCredentials } from "@/lib/guest-credentials";
import {
  careTeam,
  careDirectory,
  configuredContact,
  portalUrl,
  defaultWhatsapp,
} from "@/lib/care-team";
import { notifyByEmail, defaultNotificationEmail } from "@/lib/email";
import { digest, limit } from "@/lib/security";
import { en as strings } from "@/lib/strings";

import { NextRequest, NextResponse } from "next/server";

import { adminAuth, adminDb, adminApp } from "@/lib/admin";
import { storageEnabled } from "@/lib/features";

import { FieldValue, Timestamp } from "firebase-admin/firestore";

import { getMessaging } from "firebase-admin/messaging";

import { randomBytes } from "node:crypto";

import { z } from "zod";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    if (
      req.headers.get("origin") &&
      req.headers.get("origin") !== req.nextUrl.origin
    )
      return NextResponse.json(
        { error: strings.invalidOrigin },
        { status: 403 },
      );
    if (Number(req.headers.get("content-length") ?? 0) > 20000)
      throw Error(strings.requestTooLarge);
    const raw = await req.text();
    if (raw.length > 20000) throw Error(strings.requestTooLarge);
    const b = JSON.parse(raw);
    const type = z.string().parse(b.type);
    if (
      !storageEnabled &&
      (type === "upload" ||
        b.voice === true ||
        (type === "message" && b.kind === "voice"))
    )
      return NextResponse.json(
        { error: strings.storageDisabled },
        { status: 403 },
      );
    const ip =
      process.env.TRUST_PROXY === "true"
        ? (req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
          "unknown")
        : "shared";

    if (type === "directory")
      return NextResponse.json({
        people: await careDirectory(),
        source: "environment",
      });
    if (type === "availability") {
      await limit("availability:" + ip, 2400);
      const queueKey = z
        .string()
        .regex(/^(team|[a-zA-Z0-9_-]{1,128})$/)
        .parse(b.recipientId ?? "team");
      return NextResponse.json(await queueSnapshot(queueKey));
    }
    if (type === "forgotPassword") {
      const email = z.email().parse(z.string().trim().toLowerCase().parse(b.email));
      await limit("password-reset-ip:" + ip, 10);
      await limit("password-reset-email:" + email, 3);
      await requestPasswordReset(email);
      return NextResponse.json({ ok: true, message: resetConfirmation });
    }
    if (type === "trackingStatus") {
      await limit("tracking-status:" + ip, 2400);
      const token = z.string().regex(/^[a-f0-9]{64}$/).parse(b.trackingToken);
      const session = (await adminDb.doc("trackingSessions/" + digest(token)).get()).data();
      if (!session || session.expiresAt.toMillis() < Date.now()) throw Error("Please search again. Your private tracking session has ended.");
      const conversation = (await adminDb.doc("conversations/" + session.conversationId).get()).data();
      if (!conversation) throw Error(strings.codeNotFound);
      return NextResponse.json(await requestQueueSnapshot(conversation));
    }
    if (type === "recover" || type === "track") {
      await limit((type === "track" ? "track-lookup:" : "chat-login:") + ip, 5);
      const code = z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^(?:[A-Z0-9]{6}|[0-9]{8})$/)
        .parse(b.code);
      const snap = await adminDb.doc("recovery/" + digest(code)).get();
      if (!snap.exists) throw Error(strings.codeNotFound);
      const d = snap.data()!;
      const conversation = (
        await adminDb.doc("conversations/" + d.conversationId).get()
      ).data();
      if (!conversation) throw Error(strings.codeNotFound);
      if (b.ticketNumber !== undefined && b.ticketNumber !== "" &&
          conversation.ticketNumber !== z.coerce.number().int().positive().parse(b.ticketNumber))
        throw Error(strings.codeNotFound);
      if (
        conversation.employeeCode &&
        (conversation.employeeCode !==
          z.string().trim().toUpperCase().parse(b.employeeCode) ||
          conversation.whatsapp !==
            z
              .string()
              .transform((v) => v.replace(/[\s()-]/g, ""))
              .parse(b.whatsapp))
      )
        throw Error(strings.codeNotFound);
      if (type === "track") {
        const trackingToken = randomBytes(32).toString("hex");
        await adminDb.doc("trackingSessions/" + digest(trackingToken)).set({ conversationId: d.conversationId, expiresAt: Timestamp.fromMillis(Date.now() + 900000) });
        return NextResponse.json({ ...await requestQueueSnapshot(conversation), trackingToken });
      }
      if (conversation.status !== "accepted")
        throw Error("Please track your request for now. Chat sign-in is available after the care team accepts it.");
      return NextResponse.json({
        token: await adminAuth.createCustomToken(d.uid),
        id: d.conversationId,
        ticketNumber: conversation.ticketNumber ?? null,
      });
    }

    const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
    if (!token)
      return NextResponse.json(
        { error: strings.startSession },
        { status: 401 },
      );
    const user = await adminAuth.verifyIdToken(token, true);
    const uid = user.uid;
    const profile =
      user.firebase.sign_in_provider === "anonymous"
        ? undefined
        : (await adminDb.doc("staff/" + uid).get()).data();
    const staff =
      profile?.active === true && profile?.mustChangePassword === false;
    const doctor = staff && ["doctor", "admin"].includes(profile?.role);

    await limit("user:" + uid + (type === "queue" ? ":queue" : ""), type === "queue" ? 2400 : 100);

    if (type === "session") {
      if (profile) return NextResponse.json({ id: null });
      const session = (await adminDb.doc("guestSessions/" + uid).get()).data();
      const conversation = session?.conversationId ? (await adminDb.doc("conversations/" + session.conversationId).get()).data() : undefined;
      return NextResponse.json({ id: session?.conversationId ?? null, requestStatus: conversation?.status ?? null });
    }
    if (type === "passwordChanged") {
      if (!profile?.active) throw Error(strings.accessDenied);
      if (Date.now() - user.auth_time * 1000 > 300000)
        throw Error(strings.signInAgain);
      const password = z.string().min(12).max(128).parse(b.password);
      if (
        !/[a-z]/.test(password) ||
        !/[A-Z]/.test(password) ||
        !/[0-9]/.test(password)
      )
        throw Error(strings.passwordRequirements);
      await adminAuth.updateUser(uid, { password });
      await adminDb.doc("staff/" + uid).update({ mustChangePassword: false });
      return NextResponse.json({ ok: true });
    }

    if (type === "listDoctors") {
      if (!staff || profile?.role !== "admin")
        throw Error(strings.accessDenied);
      const docs = await adminDb
        .collection("staff")
        .where("role", "in", ["admin", "doctor"])
        .limit(100)
        .get();
      return NextResponse.json({
        doctors: docs.docs.map((d) => ({
          id: d.id,
          name: d.data().fullName || d.data().name,
          active: d.data().active,
        })),
      });
    }

    if (type === "manageDoctor") {
      if (!staff || profile?.role !== "admin")
        throw Error(strings.accessDenied);
      const doctorId = z.string().min(1).max(128).parse(b.doctorId),
        target = adminDb.doc("staff/" + doctorId),
        record = (await target.get()).data();
      if (!["admin", "doctor"].includes(record?.role) || doctorId === uid)
        throw Error(strings.accessDenied);
      if (b.reset === true) {
        const password = randomBytes(18).toString("base64url") + "aA1!";
        await target.update({ mustChangePassword: true });
        await adminAuth.updateUser(doctorId, { password });
        await adminAuth.revokeRefreshTokens(doctorId);
        return NextResponse.json({ password });
      }
      const active = z.boolean().parse(b.active);
      await target.update({ active });
      await adminAuth.updateUser(doctorId, { disabled: !active });
      await adminAuth.revokeRefreshTokens(doctorId);
      return NextResponse.json({ ok: true });
    }

    if (type === "createDoctor") {
      if (!staff || profile?.role !== "admin")
        throw Error(strings.accessDenied);
      const email = z.email().parse(b.email),
        name = z.string().min(2).max(80).parse(b.name),
        password = randomBytes(18).toString("base64url") + "aA1!";
      const accountRole = z.enum(["admin", "doctor"]).parse(b.role ?? "doctor"),
        accountWhatsapp = z
          .string()
          .regex(/^\+[1-9]\d{7,14}$/)
          .parse(b.whatsapp ?? defaultWhatsapp());
      const account = await adminAuth.createUser({
        email,
        password,
        displayName: name,
      });
      await adminDb.doc("staff/" + account.uid).set({
        role: accountRole,
        active: true,
        mustChangePassword: true,
        name,
        fullName: name,
        whatsapp: accountWhatsapp,
        createdAt: Date.now(),
      });
      return NextResponse.json({ email, password });
    }

    if (type === "push") {
      if (!doctor) throw Error(strings.accessDenied);
      await adminDb
        .doc(
          "staff/" +
            uid +
            "/tokens/" +
            digest(z.string().max(4096).parse(b.token)),
        )
        .set({ token: b.token });
      return NextResponse.json({ ok: true });
    }

    if (type === "create") {
      if (user.firebase.sign_in_provider !== "anonymous")
        throw Error(strings.guestRequired);
      await limit("create:" + ip, 10);
      await limit("create-user:" + uid, 3);
      const text = z
        .string()
        .max(6000)
        .parse(b.text ?? "");
      const category = z.enum(requestCategories).parse(b.category ?? "General support");
      const voice = z.boolean().parse(b.voice ?? false);
      if (!text.trim() && !voice) throw Error(strings.emptyRequest);
      const { employeeCode, whatsapp } = z.object({
        employeeCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,30}$/),
        whatsapp: z.string().transform((value) => value.replace(/[\s()-]/g, "")).pipe(z.string().regex(/^\+[1-9]\d{7,14}$/)),
      }).parse({ employeeCode: b.employeeCode, whatsapp: b.whatsapp });
      const recipientId = z
        .string()
        .min(1)
        .max(128)
        .parse(b.recipientId ?? "team");
      const people = await careTeam(recipientId);
      const recipients =
        recipientId === "team"
          ? people
          : people.filter((p) => p.id === recipientId || p.key === recipientId);
      if (!recipients.length) throw Error(strings.careUnavailable);
      const participants = recipients.map((p) => p.id);
      const id = adminDb.collection("conversations").doc().id;
      const notificationUrl = portalUrl(id);
      let code = "";
      let ticketNumber = 0;
      for (let i = 0; i < 10; i++) {
        code = generateRequestToken();
        try {
          await adminDb.runTransaction(async (tx) => {
            const r = adminDb.doc("recovery/" + digest(code));
            if ((await tx.get(r)).exists) throw Error("collision");
            const session = adminDb.doc("guestSessions/" + uid);
            if ((await tx.get(session)).exists)
              throw Error(strings.newGuestRequired);
            const employeeLock = adminDb.doc(
              "employeeRequests/" + digest(employeeCode),
            );
            const held = (await tx.get(employeeLock)).data();
            const existing = await tx.get(
              adminDb
                .collection("conversations")
                .where("employeeCode", "==", employeeCode)
                .where("status", "in", ["pending", "accepted"])
                .limit(1),
            );
            if (!existing.empty) throw Error(strings.activeEmployeeRequest);
            if (held && ["pending", "accepted"].includes(held.status))
              throw Error(strings.activeEmployeeRequest);
            const counterRef = adminDb.doc("queueCounters/" + recipientId);
            const counter = (await tx.get(counterRef)).data();
            ticketNumber = Number(counter?.lastNumber || 0) + 1;
            tx.set(counterRef, { lastNumber: ticketNumber });
            tx.set(employeeLock, {
              conversationId: id,
              guestId: uid,
              status: "pending",
            });
            tx.create(session, { conversationId: id });
            tx.create(r, { uid, conversationId: id });
            tx.create(adminDb.doc("conversations/" + id), {
              guestId: uid,
              doctorId: null,
              participantIds: participants,
              recipientIds: participants,
              queueKey: recipientId,
              ticketNumber,
              category,
              employeeCode,
              whatsapp,
              recipientName:
                recipientId === "team"
                  ? strings.wholeTeam
                  : recipients[0].fullName,
              acceptedByName: null,
              hasVoice: voice,
              status: "pending",
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
              guestUnread: 0,
              doctorUnread: 1,
              remarks: "",
            });
            if (text.trim())
              tx.create(
                adminDb.collection("conversations/" + id + "/messages").doc(),
                {
                  text,
                  senderId: uid,
                  createdAt: FieldValue.serverTimestamp(),
                  kind: "text",
                },
              );
          });
          break;
        } catch (e) {
          if ((e as Error).message !== "collision") throw e;
          if (i === 9) throw Error(strings.retry);
        }
      }
      await Promise.all(participants.map((person) => notify(person)));
      const emailNotification = await notifyByEmail(
        recipients.map((p) => p.notificationEmail),
        notificationUrl,
        "request",
      );
      return NextResponse.json({ id, code, ticketNumber, emailNotification });
    }

    if (type === "upload") await limit("voice:" + uid, 10);

    const id = z
      .string()
      .regex(/^[a-zA-Z0-9]{20}$/)
      .parse(b.id);
    const ref = adminDb.doc("conversations/" + id);
    const notificationUrl = portalUrl(id);
    let recipient: string | undefined;

    if (type === "message" && b.kind === "voice") {
      const path = z.string().max(250).parse(b.path);
      if (!path.startsWith("voices/" + id + "/" + uid + "/"))
        throw Error(strings.invalidAudio);
      const { getStorage } = await import("firebase-admin/storage");
      const [exists] = await getStorage(adminApp).bucket().file(path).exists();
      if (!exists) throw Error(strings.uploadFirst);
    }

    await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref),
        c = snap.data();
      if (!c) throw Error(strings.conversationNotFound);
      const isGuest = c.guestId === uid,
        isDoctor =
          doctor &&
          (c.doctorId === uid ||
            (c.status === "pending" &&
              Array.isArray(c.participantIds) &&
              c.participantIds.includes(uid)));
      if (!isGuest && !isDoctor) throw Error(strings.accessDenied);
      recipient = isGuest ? c.doctorId : undefined;

      if (type === "issueGuestCredentials") {
        if (!isDoctor || c.status !== "accepted" || c.doctorId !== uid)
          throw Error(strings.accessDenied);
        return;
      }
      if (type === "queue") {
        if (!isGuest) throw Error(strings.accessDenied);
        return;
      }
      if (type === "upload") {
        if (
          c.status !== "accepted" &&
          !(isGuest && c.status === "pending" && !c.initialVoice)
        )
          throw Error(strings.messagingUnavailable);
        const file = z.string().uuid().parse(b.file);
        tx.create(adminDb.doc("uploads/" + file), {
          uid,
          conversationId: id,
          expiresAt: Timestamp.fromMillis(Date.now() + 300000),
        });
        return;
      }

      if (type === "read") {
        const field = isGuest ? "guestUnread" : "doctorUnread";
        if (c[field] > 0) tx.update(ref, { [field]: 0 });
        return;
      }

      if (type === "status") {
        if (!isDoctor) throw Error(strings.accessDenied);
        const status = z
          .enum(["accepted", "declined", "completed"])
          .parse(b.status);
        if (!(
          (c.status === "pending" &&
            ["accepted", "declined"].includes(status)) ||
          (c.status === "accepted" && status === "completed")
        ))
          throw Error(strings.invalidTransition);
        const remarks = z
          .string()
          .max(2000)
          .parse(b.remarks ?? "");
        if (!remarks.trim()) throw Error(strings.remarksRequired);
        if (c.employeeCode) {
          const lock = adminDb.doc(
              "employeeRequests/" + digest(c.employeeCode),
            ),
            held = (await tx.get(lock)).data();
          if (status === "accepted") {
            if (
              held &&
              held.conversationId !== id &&
              ["pending", "accepted"].includes(held.status)
            )
              throw Error(strings.activeEmployeeRequest);
            tx.set(lock, {
              conversationId: id,
              guestId: c.guestId,
              status: "accepted",
            });
          } else if (held?.conversationId === id) tx.delete(lock);
        }
        tx.update(ref, {
          ...(status === "accepted" ? { credentialsReady: false, openedAt: FieldValue.serverTimestamp() } : {}),
          doctorId: uid,
          participantIds: [uid],
          acceptedByName: profile?.fullName || profile?.name || "Care team",
          status,
          remarks,
          updatedAt: FieldValue.serverTimestamp(),
          guestUnread: FieldValue.increment(1),
        });
        return;
      }

      if (type === "message") {
        if (
          c.status !== "accepted" &&
          !(
            isGuest &&
            c.status === "pending" &&
            b.kind === "voice" &&
            !c.initialVoice
          )
        )
          throw Error(strings.messagingUnavailable);
        const kind = z.enum(["text", "voice"]).parse(b.kind);
        const text = z
          .string()
          .max(6000)
          .parse(b.text ?? "");
        const path = z
          .string()
          .max(250)
          .parse(b.path ?? "");
        if (kind === "text" && !text.trim()) throw Error(strings.emptyMessage);
        if (
          kind === "voice" &&
          !new RegExp(
            "^voices/" + id + "/" + uid + "/[a-zA-Z0-9-]+\\.webm$",
          ).test(path)
        )
          throw Error(strings.invalidAudio);
        tx.create(ref.collection("messages").doc(), {
          kind,
          ...(kind === "text" ? { text } : { path }),
          senderId: uid,
          createdAt: FieldValue.serverTimestamp(),
        });
        tx.update(ref, {
          ...(kind === "voice" && c.status === "pending"
            ? { initialVoice: true }
            : {}),
          updatedAt: FieldValue.serverTimestamp(),
          [isGuest ? "doctorUnread" : "guestUnread"]: FieldValue.increment(1),
        });
        return;
      }
      throw Error(strings.unknownAction);
    });
    if (
      type === "issueGuestCredentials" ||
      (type === "status" && b.status === "accepted")
    ) {
      try {
        return NextResponse.json({
          ok: true,
          guestCredentials: await issueGuestCredentials(id, uid),
        });
      } catch {
        return NextResponse.json({
          ok: true,
          credentialsError:
            "The chat was accepted, but login details could not be created. Use Prepare chat login to retry.",
        });
      }
    }
    if (type === "queue") {
      const c = (await ref.get()).data()!;
      const base = adminDb
        .collection("conversations")
        .where("queueKey", "==", c.queueKey ?? "team");
      const [ahead, summary] = await Promise.all([
        base.where("status", "==", "pending").where("createdAt", "<", c.createdAt).count().get(),
        queueSnapshot(c.queueKey ?? "team"),
      ]);
      return NextResponse.json({
        ...summary,
        requestStatus: c.status,
        ticketNumber: c.ticketNumber ?? null,
        position: c.status === "pending" ? ahead.data().count + 1 : null,
        ahead: c.status === "pending" ? ahead.data().count : 0,
      });
    }
    if (type === "message") await notify(recipient);
    if (type === "message" && recipient) {
      let emailNotification = "failed";
      try {
        const person = (await adminDb.doc("staff/" + recipient).get()).data();
        if (person?.active) {
          const contact = configuredContact(
            person.email ?? (await adminAuth.getUser(recipient)).email,
          );
          emailNotification = await notifyByEmail(
            [
              contact?.notificationEmail ||
                person.notificationEmail ||
                defaultNotificationEmail(),
            ],
            notificationUrl,
          );
        }
      } catch {
        /* Message was already saved; notification failure is independent. */
      }
      return NextResponse.json({ ok: true, emailNotification });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg =
      e instanceof z.ZodError ? (e.issues[0]?.path[0] === "employeeCode" ? "Please enter an employee code with 2?30 letters, numbers or hyphens." : e.issues[0]?.path[0] === "whatsapp" ? "Please enter your WhatsApp number in international format, such as +923001234567." : e.issues[0]?.path[0] === "password" ? "Please use a password of at least 12 characters." : strings.checkInput) : (e as Error).message;
    const safe =
      /Too many|Please|Code not|Access denied|Conversation not|Messaging|Invalid|Message is|Write or|Request too/.test(
        msg,
      )
        ? msg
        : strings.serverUnavailable;
    return NextResponse.json({ error: safe }, { status: 400 });
  }
}

async function notify(uid?: string) {
  if (
    !uid ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    !process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY
  )
    return;
  try {
    const tokens = (
      await adminDb
        .collection("staff/" + uid + "/tokens")
        .limit(20)
        .get()
    ).docs.map((d) => d.data().token as string);
    if (tokens.length)
      await getMessaging().sendEachForMulticast({
        tokens,
        data: { title: strings.brand, body: strings.privateUpdate },
        webpush: { fcmOptions: { link: "/staff" } },
      });
  } catch {
    /* Push is best effort; Firestore remains the source of truth. */
  }
}
