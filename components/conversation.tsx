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

import { Send, LockKeyhole, Bell, BellOff, CheckCheck } from "lucide-react";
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
  privateAlerts?: boolean;
  guestReadAt?: { toMillis(): number };
  doctorReadAt?: { toMillis(): number };
  guestPresenceAt?: { toMillis(): number };
  doctorPresenceAt?: { toMillis(): number };
  lastReminderStatus?: string;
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

  const c = liveConversation ?? conversation;
  const [connected, setConnected] = useState(false);
  const [messagesReady, setMessagesReady] = useState(false);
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
  }, [id]);
  useEffect(
    () =>
      onSnapshot(
        query(
          collection(db, "conversations", id, "messages"),
          orderBy("createdAt", "desc"),
          limit(CHAT_PAGE_SIZE),
        ),
        { includeMetadataChanges: true },
        (snap) => {
          setConnected(!snap.metadata.fromCache);
          setMessagesReady(true);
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
      if (messagesReady && unread > 0 && document.visibilityState === "visible")
        void action("read", { id, messageId: messages.at(-1)?.id }).catch(() => {});
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [id, unread, messagesReady, messages]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const heartbeat = () => {
      setNow(Date.now());
      void action("presence", { id, online: document.visibilityState === "visible" }).catch(() => {});
    };
    heartbeat();
    const timer = window.setInterval(heartbeat, 30000);
    document.addEventListener("visibilitychange", heartbeat);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", heartbeat); void action("presence", { id, online: false }).catch(() => {}); };
  }, [id]);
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
  async function perform(fn: () => Promise<unknown>, message = "Your changes have been saved.") {
    setBusy(true);
    setError("");
    setSuccess("");
    setEmailNotification(undefined);
    try {
      await fn();
      setSuccess(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!c) return <><p role="status">{error ? "This conversation could not be opened. Please check your access and try again." : "Opening your conversation…"}</p>{error && <FeedbackToast key={error} message={error} />}</>;

  return (
    <section className="chat-window flex min-h-[650px] flex-col overflow-hidden sm:rounded-2xl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d8dedb] bg-[#f0f2f5] px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#d9e5df] text-sm font-semibold text-[#075e54]">{staff ? "ME" : "CT"}</span>
          <div className="min-w-0"><h2 className="truncate text-base font-semibold text-[#111b21]">{staff ? `Employee ${c.employeeCode || "request"}` : c.acceptedByName || c.recipientName || "Your care team"}</h2>
            <p className="mt-0.5 text-xs text-[#667781]" role="status">{!connected ? "Connecting..." : (staff ? c.guestPresenceAt : c.doctorPresenceAt)?.toMillis() && now - (staff ? c.guestPresenceAt : c.doctorPresenceAt)!.toMillis() < 65000 ? "Online" : "Offline"}{c.ticketNumber ? ` | Ticket #${String(c.ticketNumber).padStart(4, "0")}` : ""}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-white px-3 py-1 text-xs text-[#54656f]">{s.status[c.status]}</span>
          {staff && c.status === "accepted" && <Button type="button" size="sm" variant="ghost" disabled={busy} aria-pressed={c.privateAlerts === true} aria-label={c.privateAlerts ? "Turn email reminders off for this chat" : "Turn email reminders on for this chat"} onClick={() => void perform(async () => { await action("privateAlerts", { id, enabled: !c.privateAlerts }); })}>{c.privateAlerts ? <Bell size={17} /> : <BellOff size={17} />}{c.privateAlerts ? "Reminders on" : "Reminders off"}</Button>}
        </div>
      </header>
      <div className="flex flex-wrap items-center justify-center gap-1 bg-[#fff4c4] px-4 py-2 text-center text-[11px] text-[#54656f]"><LockKeyhole size={12} />{s.privateBody}</div>
      <details className="border-b border-[#d8dedb] bg-white/75 px-4 py-2 text-xs text-[#54656f]">
        <summary className="cursor-pointer">Chat details - {c.category || "General support"}</summary>
        <div className="grid gap-2 py-3 sm:grid-cols-2"><p>{cs.employeeCode}: <strong>{c.employeeCode || cs.legacy}</strong></p><p>{cs.whatsapp}: {c.whatsapp || "Not provided"}</p><p>{cs.recipient}: {c.recipientName || s.care}</p>{c.acceptedByName && <p>{cs.handledBy}: {c.acceptedByName}</p>}</div>
      </details>
      {staff && c.privateAlerts && ["failed", "unavailable"].includes(c.lastReminderStatus || "") && <p className="bg-[#fff4c4] px-4 py-2 text-xs text-[#80553a]">The last email reminder could not be delivered. Messages are still available here.</p>}
      {!staff && (
        <QueueStatus id={id} status={c.status} />
      )}
      {c.status === "pending" && !staff && (
        <p className="rounded-2xl bg-[#efedf6] p-5">{s.waiting}</p>
      )}
      <div
        ref={messageList}
        onScroll={() => { const list = messageList.current; if (list) stickToBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80; }}
        className="chat-messages max-h-[60dvh] min-h-72 flex-1 space-y-2 overflow-y-auto p-4 sm:px-8 sm:py-5"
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
            className={`w-fit max-w-[88%] rounded-lg px-3 py-2 text-[#111b21] shadow-sm sm:max-w-[75%] ${m.senderId === auth.currentUser?.uid ? "ml-auto rounded-tr-none bg-[#d9fdd3]" : "rounded-tl-none bg-white"}`}
          >
            <p className="text-[11px] mb-1 font-medium text-[#075e54]">
              {m.senderId === auth.currentUser?.uid ? s.you : staff ? "Employee" : s.care}
            </p>
            {m.kind === "voice" ? (
              storageEnabled ? (
                <Voice path={m.path!} />
              ) : (
                <p>{s.storageDisabled}</p>
              )
            ) : (
              <p className="whitespace-pre-wrap break-words text-sm leading-6">{m.text}</p>
            )}
            {m.createdAt && <time className="mt-2 block text-right text-[11px] text-[#637365]" dateTime={new Date(m.createdAt.toMillis()).toISOString()}>{new Date(m.createdAt.toMillis()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>}
            {m.senderId === auth.currentUser?.uid && m.createdAt && <p className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#667781]">{(staff ? c.guestReadAt : c.doctorReadAt)?.toMillis() && (staff ? c.guestReadAt : c.doctorReadAt)!.toMillis() >= m.createdAt.toMillis() ? <><CheckCheck size={14} className="text-[#53bdeb]" />Seen</> : "Sent"}</p>}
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
      {((c.status === "accepted" &&
        (staff || !auth.currentUser?.isAnonymous)) ||
        (storageEnabled &&
          !staff &&
          c.status === "pending" &&
          !messages.some((m) => m.kind === "voice"))) && (
        <form
          className="chat-composer border-t border-[#d8dedb] bg-[#f0f2f5] p-3"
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
            }, "");
          }}
        >
          <div className="flex items-end gap-2">
          {c.status === "accepted" && (
            <textarea
              aria-label={s.message}
              placeholder={s.message}
              disabled={busy}
              rows={1}
              onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !busy && text.trim()) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
              maxLength={6000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          )}
          <Button aria-label="Send message" className="min-h-11 rounded-full bg-[#008069] px-4 hover:bg-[#006e5a]" disabled={busy || (!text.trim() && !voice)}>
            <Send size={18} />
            <span className="sr-only">{s.send}</span>
          </Button>
          </div>
          {storageEnabled && <div className="mt-2"><Recorder key={recorderKey} onChange={setVoice} /></div>}
        </form>
      )}
      <EmailNotice status={emailNotification} />
      {staff && (c.status === "pending" || c.status === "accepted") && (
        <details open={c.status === "pending"} className="space-y-3 border-t border-[#d8dedb] bg-white p-4">
          <summary className="cursor-pointer text-xs font-medium text-[#54656f]">{c.status === "pending" ? "Accept or reject request" : "Complete this conversation"}</summary>
          <textarea
            aria-label={s.remarks}
            placeholder={c.status === "pending" ? "Remarks (optional when accepting; required when rejecting)" : cs.remarksHint}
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
                disabled={busy || (status !== "accepted" && !remarks.trim())}
                variant={status === "declined" ? "outline" : "default"}
                onClick={() =>
                  perform(async () => {
                    await action("status", { id, status, remarks });
                    setRemarks("");
                  })
                }
              >
                {status === "accepted"
                  ? "Accept and open chat"
                  : status === "declined"
                    ? s.decline
                    : s.complete}
              </Button>
            ))}
          </div>
        </details>
      )}
      {["completed", "declined"].includes(c.status) && <p>{s.closed}</p>}
      {error ? <FeedbackToast key={error} message={error} /> : success && !emailNotification ? <FeedbackToast key={success} message={success} tone="success" /> : null}
    </section>
  );
}
