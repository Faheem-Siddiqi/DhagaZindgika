"use client";
import { notify } from "@/lib/toast";
import { FeedbackToast } from "./feedback-toast";
import { EmailNotice } from "./email-notice";

import { useEffect, useRef, useState } from "react";

import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  limit,
  startAfter,
  getDocs,
  type QueryDocumentSnapshot,
  type DocumentData,
} from "firebase/firestore";

import { loadVoice, sendVoice } from "@/lib/attachments";
import { storageEnabled, CHAT_PAGE_SIZE } from "@/lib/features";

import { auth, db } from "@/lib/firebase";

import { action } from "@/lib/api";

import { en as s } from "@/lib/strings";
import { chatStrings as cs } from "@/lib/chat-strings";
import { QueueStatus } from "./queue-status";

import { Button } from "./ui/button";

import { Recorder } from "./recorder";

import { Send, LockKeyhole } from "lucide-react";
import Link from "next/link";

export type Conversation = {
  id: string;
  status: keyof typeof s.status;
  guestId: string;
  doctorId: string;
  guestUnread: number;
  doctorUnread: number;
  remarks: string;
  employeeCode?: string;
  category?: string;
  ticketNumber?: number;
  whatsapp?: string;
  recipientName?: string;
  acceptedByName?: string;
  participantIds?: string[];
  credentialsReady?: boolean;
  chatUsername?: string;
};

type Message = {
  id: string;
  kind: string;
  text?: string;
  path?: string;
  senderId: string;
  createdAt?: { toMillis(): number };
};

function Voice({ path }: { path: string }) {
  const [url, setUrl] = useState(""),
    [error, setError] = useState(false);
  useEffect(() => {
    let active = true,
      object = "";
    loadVoice(path)
      .then((b) => {
        object = URL.createObjectURL(b);
        if (active) setUrl(object);
        else URL.revokeObjectURL(object);
      })
      .catch(() => { setError(true); notify.error(s.audioUnavailable); });
    return () => {
      active = false;
      if (object) URL.revokeObjectURL(object);
    };
  }, [path]);
  return url ? (
    <audio controls src={url} aria-label={s.voice} />
  ) : (
    <span>{error ? s.audioUnavailable : s.voice + "…"}</span>
  );
}

export function ConversationView({
  id,
  staff = false,
  conversation,
}: {
  id: string;
  staff?: boolean;
  conversation?: Conversation;
}) {
  const [liveConversation, setC] = useState<Conversation>(),
    [messages, setMessages] = useState<Message[]>([]),
    [text, setText] = useState(""),
    [voice, setVoice] = useState<Blob | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [success, setSuccess] = useState(""),
    [remarks, setRemarks] = useState(""),
    [recorderKey, setRecorderKey] = useState(0);

  const c = conversation ?? liveConversation;
  const [guestCredentials, setGuestCredentials] = useState<{
    username: string;
    password: string;
    url: string;
  } | null>(null);
  const [emailNotification, setEmailNotification] = useState<string>();
  const [older, setOlder] = useState<Message[]>([]),
    [hasEarlier, setHasEarlier] = useState(false),
    [historyBusy, setHistoryBusy] = useState(false);
  const messageList = useRef<HTMLDivElement | null>(null);
  const stickToBottom = useRef(true);
  useEffect(() => {
    const list = messageList.current;
    if (list && stickToBottom.current) list.scrollTop = list.scrollHeight;
  }, [messages]);
  const tail = useRef<QueryDocumentSnapshot<DocumentData> | null>(null),
    historyTail = useRef<QueryDocumentSnapshot<DocumentData> | null>(null),
    historyExhausted = useRef(false);
  useEffect(() => {
    if (conversation) return;
    return onSnapshot(
      doc(db, "conversations", id),
      (v) =>
        setC(
          v.exists() ? ({ id: v.id, ...v.data() } as Conversation) : undefined,
        ),
      () => {
        setC(undefined);
        setMessages([]);
        setError(s.accessDenied);
      },
    );
  }, [id, conversation]);
  useEffect(
    () =>
      onSnapshot(
        query(
          collection(db, "conversations", id, "messages"),
          orderBy("createdAt", "desc"),
          limit(CHAT_PAGE_SIZE),
        ),
        (snap) => {
          tail.current = snap.docs.at(-1) ?? null;
          setHasEarlier(
            !historyExhausted.current && snap.size === CHAT_PAGE_SIZE,
          );
          const removed = snap
            .docChanges()
            .filter((change) => change.type === "removed")
            .map(
              (change) =>
                ({ id: change.doc.id, ...change.doc.data() }) as Message,
            );
          if (removed.length)
            setOlder((previous) =>
              [
                ...new Map(
                  [...previous, ...removed].map((m) => [m.id, m]),
                ).values(),
              ].sort(
                (a, b) =>
                  (a.createdAt?.toMillis() ?? 0) -
                  (b.createdAt?.toMillis() ?? 0),
              ),
            );
          setMessages(
            snap.docs
              .map((d) => ({ id: d.id, ...d.data() }) as Message)
              .reverse(),
          );
        },
        () => setError(s.error),
      ),
    [id],
  );
  const unread = c ? (staff ? c.doctorUnread : c.guestUnread) : 0;
  useEffect(() => {
    const mark = () => {
      if (unread > 0 && document.visibilityState === "visible")
        void action("read", { id }).catch(() => {});
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [id, unread]);
  async function earlier() {
    const cursor = historyTail.current ?? tail.current;
    if (!cursor) return;
    setHistoryBusy(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, "conversations", id, "messages"),
          orderBy("createdAt", "desc"),
          startAfter(cursor),
          limit(CHAT_PAGE_SIZE),
        ),
      );
      historyTail.current = snap.docs.at(-1) ?? cursor;
      setOlder((previous) => [
        ...snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Message)
          .reverse(),
        ...previous,
      ]);
      historyExhausted.current = snap.size < CHAT_PAGE_SIZE;
      setHasEarlier(!historyExhausted.current);
    } catch {
      setError(s.error);
    } finally {
      setHistoryBusy(false);
    }
  }
  const visibleMessages = [
    ...older.filter((m) => !messages.some((recent) => recent.id === m.id)),
    ...messages,
  ];
  async function perform(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setSuccess("");
    setEmailNotification(undefined);
    try {
      await fn();
      setSuccess("Your changes have been saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!c) return <><p role="status">{error ? "This conversation could not be opened. Please check your access and try again." : "Opening your conversation…"}</p>{error && <FeedbackToast key={error} message={error} />}</>;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-3"><span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#e8f3ff] text-sm font-semibold text-[#0a66c2]">{staff ? "ME" : "CT"}</span><div><h2 className="text-xl font-semibold">{staff ? `Employee ${c.employeeCode || "request"}` : c.acceptedByName || c.recipientName || "Your care team"}</h2><p className="mt-1 text-xs text-[#637365]">{staff ? "Private care conversation" : "A private space to talk"}</p></div></div>
        <span className="rounded-full bg-[#e8eddf] px-4 py-2 text-sm">
          {s.status[c.status]}
        </span>
      </div>
      <p className="flex gap-2 text-sm text-[#637365]">
        <LockKeyhole size={16} />
        {s.privateBody}
      </p>
      <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-[#e8f3ff] px-3 py-2 text-[#0a66c2]">{c.ticketNumber ? `Ticket #${String(c.ticketNumber).padStart(4, "0")}` : "Request"}</span><span className="rounded-full bg-[#f1f3eb] px-3 py-2">{c.category || "General support"}</span></div>
      <div className="grid sm:grid-cols-2 gap-3 rounded-2xl bg-white border border-[#e1e7db] p-4 text-sm">
        <p>
          {cs.employeeCode}: <strong>{c.employeeCode || cs.legacy}</strong>
        </p>
        <p>
          {cs.whatsapp}: <strong>{c.whatsapp || "—"}</strong>
        </p>
        <p>
          {cs.recipient}: {c.recipientName || s.care}
        </p>
        {c.acceptedByName && (
          <p>
            {cs.handledBy}: <strong>{c.acceptedByName}</strong>
          </p>
        )}
      </div>
      {!staff && (
        <QueueStatus id={id} status={c.status} />
      )}
      {c.status === "pending" && !staff && (
        <p className="rounded-2xl bg-[#efedf6] p-5">{s.waiting}</p>
      )}
      <div
        ref={messageList}
        onScroll={() => { const list = messageList.current; if (list) stickToBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80; }}
        className="max-h-[480px] min-h-52 overflow-y-auto space-y-4 rounded-2xl border border-[#e3e9ee] bg-[#f7f9fb] p-4 sm:p-5"
        aria-live="polite"
      >
        {hasEarlier && (
          <div className="text-center">
            <Button
              variant="ghost"
              size="sm"
              disabled={historyBusy}
              onClick={() => void earlier()}
            >
              {s.earlierMessages}
            </Button>
          </div>
        )}
        {visibleMessages.map((m) => (
          <div
            key={m.id}
            className={`rounded-2xl p-4 max-w-[88%] w-fit ${m.senderId === auth.currentUser?.uid ? "ml-auto bg-[#e3ebdd]" : "bg-white border border-[#e5e7df]"}`}
          >
            <p className="text-xs mb-2 text-[#687567]">
              {m.senderId === auth.currentUser?.uid ? s.you : s.care}
            </p>
            {m.kind === "voice" ? (
              storageEnabled ? (
                <Voice path={m.path!} />
              ) : (
                <p>{s.storageDisabled}</p>
              )
            ) : (
              <p className="whitespace-pre-wrap break-words text-sm leading-7">{m.text}</p>
            )}
            {m.createdAt && <time className="mt-2 block text-right text-[11px] text-[#637365]" dateTime={new Date(m.createdAt.toMillis()).toISOString()}>{new Date(m.createdAt.toMillis()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>}
          </div>
        ))}
      </div>
      {c.remarks && (
        <div className="bg-[#f4e9df] rounded-2xl p-5">
          <h3 className="text-xl mb-2">{cs.remarksSaved}</h3>
          <p className="whitespace-pre-wrap">{c.remarks}</p>
        </div>
      )}
      {!staff && c.status === "accepted" && auth.currentUser?.isAnonymous && (
        <div className="rounded-2xl bg-[#e8eddf] p-5 space-y-3">
          <p>Your request has been accepted. Use Continue Conversation with your employee code and private access code to open your chat.</p>
          <Button asChild size="sm">
            <Link href="/chat-login">{cs.guestLogin}</Link>
          </Button>
        </div>
      )}
      {staff && c.status === "accepted" && (
        <details className="rounded-2xl border border-[#dfe5d8] bg-white p-5 space-y-3">
          <summary className="cursor-pointer text-sm font-medium">Older chat sign-in options</summary>
          <p className="text-xs leading-6 text-[#637365]">Users can continue with their phone number, ticket, employee code and private access code. These older username sign-in options are optional.</p>
          {guestCredentials ? (
            <>
              <dl className="space-y-2 text-sm">
                <div>
                  <dt>{cs.username}</dt>
                  <dd className="font-mono break-all select-all">
                    {guestCredentials.username}
                  </dd>
                </div>
                <div>
                  <dt>{cs.guestPassword}</dt>
                  <dd className="font-mono break-all select-all">
                    {guestCredentials.password}
                  </dd>
                </div>
              </dl>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  perform(async () => {
                    await navigator.clipboard.writeText(
                      `${cs.username}: ${guestCredentials.username}\n${cs.guestPassword}: ${guestCredentials.password}\n${guestCredentials.url}`,
                    );
                  })
                }
              >
                {cs.sendLogin}
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              onClick={() =>
                perform(async () => {
                  const r = await action("issueGuestCredentials", { id });
                  if (r.guestCredentials)
                    setGuestCredentials(r.guestCredentials);
                  else throw Error(cs.credentialsFailed);
                })
              }
            >
              {c.credentialsReady ? cs.resetLogin : cs.prepareLogin}
            </Button>
          )}
          <p className="text-xs leading-5">{cs.resetHint}</p>
        </details>
      )}
      {((c.status === "accepted" &&
        (staff || !auth.currentUser?.isAnonymous)) ||
        (storageEnabled &&
          !staff &&
          c.status === "pending" &&
          !messages.some((m) => m.kind === "voice"))) && (
        <form
          className="chat-composer space-y-3 rounded-2xl border border-[#dce6ed] bg-white p-4"
          onSubmit={(e) => {
            e.preventDefault();
            perform(async () => {
              if (text.trim()) {
                const r = await action("message", { id, kind: "text", text });
                setEmailNotification(r.emailNotification);
              }
              if (voice) {
                const r = await sendVoice(id, voice);
                setEmailNotification(r.emailNotification);
              }
              setText("");
              setVoice(null);
              setRecorderKey((k) => k + 1);
            });
          }}
        >
          {c.status === "accepted" && (
            <textarea
              aria-label={s.message}
              placeholder={s.message}
              maxLength={6000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          )}
          {storageEnabled && <Recorder key={recorderKey} onChange={setVoice} />}
          <Button disabled={busy || (!text.trim() && !voice)}>
            <Send size={18} />
            {s.send}
          </Button>
        </form>
      )}
      <EmailNotice status={emailNotification} />
      {staff && (c.status === "pending" || c.status === "accepted") && (
        <div className="space-y-4 border-t border-[#dce2d8] pt-6">
          <textarea
            aria-label={s.remarks}
            placeholder={cs.remarksHint}
            value={remarks}
            maxLength={2000}
            onChange={(e) => setRemarks(e.target.value)}
          />
          <div className="flex gap-3 flex-wrap">
            {(c.status === "pending"
              ? ["accepted", "declined"]
              : ["completed"]
            ).map((status) => (
              <Button
                key={status}
                disabled={busy || !remarks.trim()}
                variant={status === "declined" ? "outline" : "default"}
                onClick={() =>
                  perform(async () => {
                    const r = await action("status", { id, status, remarks });
                    if (r.guestCredentials)
                      setGuestCredentials(r.guestCredentials);
                    if (r.credentialsError) notify.info("The request is accepted. The user can continue with their ticket and private access code.");
                    setRemarks("");
                  })
                }
              >
                {status === "accepted"
                  ? s.accept
                  : status === "declined"
                    ? s.decline
                    : s.complete}
              </Button>
            ))}
          </div>
        </div>
      )}
      {["completed", "declined"].includes(c.status) && <p>{s.closed}</p>}
      {error ? <FeedbackToast key={error} message={error} /> : success && !emailNotification ? <FeedbackToast key={success} message={success} tone="success" /> : null}
    </section>
  );
}
