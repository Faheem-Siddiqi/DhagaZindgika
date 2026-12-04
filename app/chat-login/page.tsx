"use client";
import { ContinueConversationForm } from "@/components/continue-conversation-form";
import { notify } from "@/lib/toast";
import { FeedbackToast } from "@/components/feedback-toast";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  setPersistence,
  inMemoryPersistence,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { auth } from "@/lib/firebase";
import { action } from "@/lib/api";
import { chatStrings as s } from "@/lib/chat-strings";
import { en } from "@/lib/strings";
import { Button } from "@/components/ui/button";
import { ConversationView } from "@/components/conversation";
export default function ChatLogin() {
  const [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [id, setId] = useState(""),
    [busy, setBusy] = useState(false),

    [error, setError] = useState("");
  const activeChat = useRef(false);
  function closeChat() { setId(""); activeChat.current = false; void signOut(auth).catch((error) => notify.error(error)); }
  useEffect(() => {
    const hide = () => { if (activeChat.current) { activeChat.current = false; setId(""); void signOut(auth); } };
    window.addEventListener("pagehide", hide);
    return () => { window.removeEventListener("pagehide", hide); if (activeChat.current) { activeChat.current = false; void signOut(auth); } };
  }, []);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const name = username.trim().toLowerCase();
      if (!/^dhaga-[a-f0-9]{16}$/.test(name)) throw Error(en.checkInput);
      await setPersistence(auth, inMemoryPersistence);
      await signInWithEmailAndPassword(
        auth,
        name + "@chat.dhaga.invalid",
        password,
      );
      const session = await action("session");
      if (!session.id || session.requestStatus !== "accepted") { await signOut(auth); throw Error("Chat is available after acceptance."); }
      activeChat.current = true; setId(session.id);
      setPassword("");
    } catch {
      setError(s.loginFailed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="max-w-3xl mx-auto px-5 py-8">
      <header className="flex items-center justify-between gap-3 mb-8">
        <Link className="serif text-3xl" href="/" onClick={closeChat}>
          {en.brand}
        </Link>
        {id && (
          <Button
            size="sm"
            variant="outline"
            onClick={closeChat}
          >
            {en.logout}
          </Button>
        )}
      </header>
      {id ? (
        <div className="rounded-3xl border border-[#dce4d4] bg-[#f1f4ea] p-5 sm:p-8">
          <ConversationView key={id} id={id} />
        </div>
      ) : (
        <div className="space-y-7"><section className="rounded-3xl border border-[#dce4d4] bg-white p-6 sm:p-8"><ContinueConversationForm onRecovered={(request) => { activeChat.current = true; setId(request.id); }} /></section><details className="rounded-2xl border border-[#dce4d4] bg-white p-5"><summary className="cursor-pointer text-sm font-medium">Have an older chat username and password?</summary>
        <form
          className="max-w-md mx-auto rounded-3xl border border-[#dce4d4] bg-[#f1f4ea] p-6 sm:p-8 space-y-5"
          onSubmit={login}
        >
          <h1 className="text-3xl">{s.guestLogin}</h1>
          <p className="text-sm leading-6 text-[#637365]">{s.loginHint}</p>
          <label className="block text-sm">
            {s.username}
            <input
              required
              autoComplete="username"
              autoCapitalize="none"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            {s.guestPassword}
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <Button size="sm" disabled={busy}>
            {en.login}
          </Button>
          <p className="text-sm"><Link className="underline" href="/forgot-password">Forgot password?</Link></p>
          <p className="text-sm">
            <Link className="underline" href="/">
              {en.resume}
            </Link>
          </p>
        </form></details></div>
      )}
      {error && <FeedbackToast key={error} message={error} />}
    </main>
  );
}
