"use client";
import { notify } from "@/lib/toast";
import { FeedbackToast } from "@/components/feedback-toast";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";

import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  startAfter,
  type QueryDocumentSnapshot,
  type DocumentData,
} from "firebase/firestore";

import { getMessaging, getToken, isSupported } from "firebase/messaging";

import { Bell, Leaf, LogOut } from "lucide-react";

import { auth, db, app } from "@/lib/firebase";

import { action } from "@/lib/api";
import { chatStrings as cs } from "@/lib/chat-strings";
import { CHAT_PAGE_SIZE } from "@/lib/features";

import { en as s } from "@/lib/strings";

import { Button } from "@/components/ui/button";

import { ConversationView, type Conversation } from "@/components/conversation";
import { requestCategories } from "@/lib/request-options";
import { CareTeamChatPreview } from "@/components/care-team-chat-preview";

type Profile = {
  role: string;
  mustChangePassword: boolean;
  active: boolean;
  name: string;
  fullName?: string;
  whatsapp?: string;
};

export default function Staff() {
  const [newRole, setNewRole] = useState("admin"),
    [newWhatsapp, setNewWhatsapp] = useState("+923075011252"),
    [workspace, setWorkspace] = useState("chats"),
    [searchInput, setSearchInput] = useState(""),
    [employeeFilter, setEmployeeFilter] = useState("");
  const historyExhausted = useRef(false);
  const previousUnread = useRef(0),
    tail = useRef<QueryDocumentSnapshot<DocumentData> | null>(null),
    olderTail = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [older, setOlder] = useState<Conversation[]>([]),
    [hasOlder, setHasOlder] = useState(false),
    [historyBusy, setHistoryBusy] = useState(false);
  const [doctors, setDoctors] = useState<
      { id: string; name: string; active: boolean }[]
    >([]),
    [uid, setUid] = useState(""),
    [profile, setProfile] = useState<Profile | null>(null),
    [loading, setLoading] = useState(true),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [rows, setRows] = useState<Conversation[]>([]),
    [selected, setSelected] = useState(""),
    [filter, setFilter] = useState("all"),
    [categoryFilter, setCategoryFilter] = useState("all"),
    [credentials, setCredentials] = useState(""),
    [notice, setNotice] = useState("");

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUid(u && !u.isAnonymous ? u.uid : "");
        setProfile(null);
        setLoading(false);
        setRows([]);
        setOlder([]);
        olderTail.current = null;
        historyExhausted.current = false;
        tail.current = null;
        previousUnread.current = 0;
        const chat = new URLSearchParams(window.location.search).get("chat");
        setSelected(chat && /^[a-zA-Z0-9]{20}$/.test(chat) ? chat : "");
      }),
    [],
  );

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      doc(db, "staff", uid),
      (d) => setProfile(d.exists() ? (d.data() as Profile) : null),
      () => setError(s.error),
    );
  }, [uid]);

  useEffect(() => {
    if (
      workspace !== "chats" ||
      !uid ||
      !profile?.active ||
      profile.mustChangePassword ||
      !["admin", "doctor"].includes(profile.role)
    )
      return;
    return onSnapshot(
      query(
        collection(db, "conversations"),
        where("participantIds", "array-contains", uid),
        ...(employeeFilter
          ? [where("employeeCode", "==", employeeFilter)]
          : []),
        orderBy("updatedAt", "desc"),
        limit(CHAT_PAGE_SIZE),
      ),
      (snap) => {
        tail.current = snap.docs.at(-1) ?? null;
        setHasOlder(!historyExhausted.current && snap.size === CHAT_PAGE_SIZE);
        const next = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as Conversation,
        );
        const count = next.reduce((n, c) => n + c.doctorUnread, 0);
        if (count > previousUnread.current) setNotice(s.privateUpdate);
        previousUnread.current = count;
        setRows(next);
      },
      () => setError(s.error),
    );
  }, [
    uid,
    profile?.active,
    profile?.mustChangePassword,
    profile?.role,
    employeeFilter,
    workspace,
  ]);

  const conversations = [
    ...rows,
    ...older.filter((c) => !rows.some((recent) => recent.id === c.id)),
  ];
  async function loadOlder() {
    const cursor = olderTail.current ?? tail.current;
    if (!cursor) return;
    setHistoryBusy(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, "conversations"),
          where("participantIds", "array-contains", uid),
          ...(employeeFilter
            ? [where("employeeCode", "==", employeeFilter)]
            : []),
          orderBy("updatedAt", "desc"),
          startAfter(cursor),
          limit(CHAT_PAGE_SIZE),
        ),
      );
      olderTail.current = snap.docs.at(-1) ?? cursor;
      setOlder((previous) => [
        ...previous,
        ...snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Conversation),
      ]);
      historyExhausted.current = snap.size < CHAT_PAGE_SIZE;
      setHasOlder(!historyExhausted.current);
    } catch {
      setError(s.error);
    } finally {
      setHistoryBusy(false);
    }
  }
  async function run(fn: () => Promise<unknown>) {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function enablePush() {
    if (!(await isSupported())) throw Error(s.unsupportedNotifications);
    if ((await Notification.requestPermission()) !== "granted")
      throw Error(s.deniedNotifications);
    const reg = await navigator.serviceWorker.register(
      "/firebase-messaging-sw.js",
    );
    const token = await getToken(getMessaging(app), {
      vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
      serviceWorkerRegistration: reg,
    });
    await action("push", { token });
    notify.success(s.notice);
  }

  return (
    <main className="max-w-7xl mx-auto p-5 md:p-10">
      <header className="flex justify-between items-center mb-12">
        <Link href="/" className="serif text-3xl flex gap-3 items-center">
          <Leaf size={28} />
          {s.brand} <span className="text-lg">{s.staff}</span>
        </Link>
        {uid && (
          <Button
            variant="ghost"
            onClick={() => {
              setCredentials("");
              setPassword("");
              setEmail("");
              setNotice("");
              void signOut(auth).then(() => notify.success("You have signed out.")).catch((error) => notify.error(error));
            }}
          >
            <LogOut size={18} />
            {s.logout}
          </Button>
        )}
      </header>
      {profile?.active &&
        !profile.mustChangePassword &&
        ["admin", "doctor"].includes(profile.role) && (
          <nav className="flex flex-wrap gap-3 mb-7">
            <Button size="sm" variant={workspace === "team-chat" ? "default" : "outline"} onClick={() => setWorkspace("team-chat")}>
              Team chat
            </Button>
            <Button
              size="sm"
              variant={workspace === "chats" ? "default" : "outline"}
              onClick={() => setWorkspace("chats")}
            >
              {cs.chatTab}
            </Button>
            {profile.role === "admin" && <Button
              size="sm"
              variant={workspace === "accounts" ? "default" : "outline"}
              onClick={() => setWorkspace("accounts")}
            >
              {cs.teamTab}
            </Button>}
          </nav>
        )}
      {loading ? (
        <p>Loading…</p>
      ) : !uid ? (
        <form
          className="max-w-md mx-auto rounded-3xl bg-[#eef1e7] p-8 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await signInWithEmailAndPassword(auth, email, password);
              setPassword("");
              notify.success("You're signed in to the care-team portal.");
            });
          }}
        >
          <h1 className="text-4xl mb-8">{s.signIn}</h1>
          <label className="block">
            {s.email}
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block">
            {s.password}
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <Button disabled={busy}>{s.login}</Button>
          <Link href="/forgot-password" className="block text-sm font-medium underline">Forgot password?</Link>
        </form>
      ) : !profile ? (
        <p>{s.staffRequired}</p>
      ) : !profile.active ? (
        <p>{s.inactive}</p>
      ) : profile.mustChangePassword ? (
        <form
          className="max-w-md mx-auto space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await action("passwordChanged", { password });
              await signInWithEmailAndPassword(
                auth,
                auth.currentUser!.email!,
                password,
              );
              setPassword("");
              notify.success("Your password has been updated. Welcome to your care-team workspace.");
            });
          }}
        >
          <h1 className="text-4xl">{s.changePassword}</h1>
          <label>
            {s.newPassword}
            <input
              autoComplete="new-password"
              type="password"
              minLength={12}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <p className="text-sm text-[#637365] mt-3">Use at least 12 characters, including uppercase and lowercase letters and a number.</p>
          <Button className="mt-6" disabled={busy}>{busy ? "Updating password?" : s.updatePassword}</Button>
        </form>
      ) : workspace === "team-chat" ? (
        <CareTeamChatPreview />
      ) : profile.role === "admin" && workspace === "accounts" ? (
        <section className="max-w-xl mx-auto">
          <h1 className="text-4xl mb-8">{cs.accounts}</h1>
          <Button
            variant="outline"
            onClick={() =>
              run(async () => {
                const r = await action("listDoctors");
                setDoctors(r.doctors);
                notify.success("Care-team list refreshed.");
              })
            }
          >
            {cs.refreshAccounts}
          </Button>
          <div className="space-y-3 my-6">
            {doctors.map((d) => (
              <div key={d.id} className="bg-white rounded-xl p-4 space-y-3">
                <p>{d.name}</p>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || d.id === uid}
                  onClick={() =>
                    run(async () => {
                      await action("manageDoctor", {
                        doctorId: d.id,
                        active: !d.active,
                      });
                      notify.success(d.active ? "Care-team account deactivated." : "Care-team account activated.");
                      setDoctors((ds) =>
                        ds.map((x) =>
                          x.id === d.id ? { ...x, active: !x.active } : x,
                        ),
                      );
                    })
                  }
                >
                  {d.active ? s.disable : s.enable}
                </Button>{" "}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || d.id === uid}
                  onClick={() =>
                    run(async () => {
                      const r = await action("manageDoctor", {
                        doctorId: d.id,
                        reset: true,
                      });
                      setCredentials(r.password);
                      notify.success("Temporary password created. Share it securely with the account owner.");
                    })
                  }
                >
                  {s.resetPassword}
                </Button>
              </div>
            ))}
          </div>
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const r = await action("createDoctor", {
                  email,
                  name,
                  role: newRole,
                  whatsapp: newWhatsapp,
                });
                setCredentials(`${r.email}\n${r.password}`);
                setEmail("");
                setName("");
                notify.success("Care-team account created. The login details are shown below.");
              });
            }}
          >
            <label className="block text-sm">
              {cs.accountRole}
              <select
                className="w-full rounded-xl border p-3 bg-white"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
              >
                <option value="admin">{cs.admin}</option>
                <option value="doctor">{cs.doctor}</option>
              </select>
            </label>
            <label className="block text-sm">
              {cs.whatsapp}
              <input
                required
                type="tel"
                value={newWhatsapp}
                onChange={(e) => setNewWhatsapp(e.target.value)}
              />
            </label>
            <label className="block">
              {cs.fullName}
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="block">
              {s.email}
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <Button disabled={busy}>{cs.createAccount}</Button>
          </form>
          {credentials && (
            <div className="bg-[#eee8f2] rounded-2xl p-6 mt-8">
              <p>{s.credentials}</p>
              <pre className="whitespace-pre-wrap break-all mt-3">
                {credentials}
              </pre>
            </div>
          )}
        </section>
      ) : (
        <>
          <div className="flex flex-wrap justify-between gap-4 mb-9">
            <div>
              <p className="text-sm text-[#78816f] mb-3">
                {s.welcome} {profile.fullName || profile.name}
              </p>
              <h1 className="text-5xl">{s.dashboard}</h1>
            </div>
            <Button variant="outline" onClick={() => run(enablePush)}>
              <Bell size={18} />
              {s.notifications}
            </Button>
          </div>
          <div className="grid lg:grid-cols-[340px_1fr] gap-0 overflow-hidden rounded-2xl border border-[#dfe5d8] bg-white shadow-sm">
            <aside className="border-b lg:border-b-0 lg:border-r border-[#dfe5d8] bg-[#f8faf9] p-5">
              <h2 className="text-2xl mb-5">
                {s.inbox}{" "}
                <span className="text-base">
                  ({rows.reduce((n, c) => n + c.doctorUnread, 0)} {s.unread})
                </span>
              </h2>
              <form
                className="space-y-2 mb-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  setOlder([]);
                  olderTail.current = null;
                  historyExhausted.current = false;
                  setEmployeeFilter(searchInput.trim().toUpperCase());
                  setSelected("");
                }}
              >
                <input
                  aria-label={cs.search}
                  placeholder={cs.employeeCode}
                  maxLength={30}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button size="sm">{cs.search}</Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSearchInput("");
                      setEmployeeFilter("");
                      setSelected("");
                      setOlder([]);
                      olderTail.current = null;
                      historyExhausted.current = false;
                    }}
                  >
                    {cs.clear}
                  </Button>
                </div>
              </form>
              <div className="mb-5 flex flex-wrap gap-2" aria-label="Request status">
                {[["all", "All"], ["pending", "Requested"], ["accepted", "Accepted"], ["declined", "Rejected"], ["completed", "Completed"]].map(([value,label]) => <button type="button" key={value} aria-pressed={filter === value} onClick={() => { setFilter(value); setSelected(""); }} className={`rounded-full border px-3 py-2 text-xs font-medium ${filter === value ? "border-[#0a66c2] bg-[#e8f3ff] text-[#0a66c2]" : "border-[#dfe5d8] bg-white text-[#637365]"}`}>{label}</button>)}
              </div>
              <label htmlFor="inbox-category" className="mb-2 block text-xs font-medium text-[#637365]">Request category</label>
              <select id="inbox-category" aria-label="Filter by request category" value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setSelected(""); }} className="mb-4 w-full rounded-xl border border-[#dfe5d8] bg-white p-3 text-sm"><option value="all">All categories</option>{requestCategories.map((category) => <option key={category}>{category}</option>)}</select>
              <p className="mb-4 text-xs leading-5 text-[#637365]">Showing loaded requests. Load older conversations to include more history.</p>
              <div className="space-y-3">
                {conversations
                  .filter((c) => (filter === "all" || c.status === filter) && (categoryFilter === "all" || (c.category || "General support") === categoryFilter))
                  .map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setSelected(c.id)}
                      className={`text-left w-full rounded-2xl p-4 border ${selected === c.id ? "bg-white border-[#718567]" : "border-transparent hover:bg-white/60"}`}
                    >
                      <span className="block font-medium mb-2">
                        {c.employeeCode || cs.legacy}
                        <span className="float-right text-xs text-[#637365]">{c.ticketNumber ? `#${String(c.ticketNumber).padStart(4, "0")}` : ""}</span>
                      </span>
                      <span className="text-sm text-[#687660]">
                        {s.status[c.status]}
                      </span>
                      <span className="mt-2 block text-xs text-[#637365]">{c.category || "General support"}</span>
                      {c.doctorUnread > 0 && (
                        <span className="float-right rounded-full bg-[#456147] text-white text-xs px-2 py-1">
                          {c.doctorUnread}
                        </span>
                      )}
                    </button>
                  ))}
                {!conversations.some((c) => (filter === "all" || c.status === filter) && (categoryFilter === "all" || (c.category || "General support") === categoryFilter)) && (
                  <p className="text-[#78816f] py-8">{s.empty}</p>
                )}
              </div>
              {hasOlder && (
                <Button
                  className="mt-4 w-full"
                  size="sm"
                  variant="outline"
                  disabled={historyBusy}
                  onClick={() => void loadOlder()}
                >
                  {s.olderConversations}
                </Button>
              )}
            </aside>
            <div className="min-w-0 bg-white p-5 md:p-7">
              {selected ? (
                <ConversationView
                  key={selected}
                  id={selected}
                  staff
                  conversation={conversations.find((c) => c.id === selected)}
                />
              ) : (
                <div className="py-28 text-center text-[#7c8873]">
                  <Leaf size={40} className="mx-auto mb-5" />
                  <h2 className="text-3xl">{s.chooseConversation}</h2>
                  <p className="mt-3">{s.story}</p>
                </div>
              )}
            </div>
          </div>
        </>
      )}
      {notice && <FeedbackToast key={notice} message={notice} tone="info" />}
      {error && <FeedbackToast key={error} message={error} />}
    </main>
  );
}
