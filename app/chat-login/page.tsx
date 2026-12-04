"use client";
import { ContinueConversationForm } from "@/components/continue-conversation-form";
import { notify } from "@/lib/toast";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { ConversationView } from "@/components/conversation";

export default function ChatLogin() {
  const [id, setId] = useState("");
  const [loginVersion, setLoginVersion] = useState(0);
  const activeChat = useRef(false);
  function closeChat() {
    const wasActive = activeChat.current;
    activeChat.current = false;
    setId(""); setLoginVersion((version) => version + 1);
    if (wasActive) void signOut(auth).catch((error) => notify.error(error));
  }
  useEffect(() => {
    const hide = () => {
      setId(""); setLoginVersion((version) => version + 1);
      if (activeChat.current) { activeChat.current = false; void signOut(auth); }
    };
    window.addEventListener("pagehide", hide);
    window.addEventListener("popstate", hide);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("popstate", hide);
      if (activeChat.current) { activeChat.current = false; void signOut(auth); }
    };
  }, []);
  return <main className="mx-auto max-w-4xl px-5 py-8">
    <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
      <Link href="/" onClick={closeChat} className="text-3xl">Dhaga</Link>
      <div className="flex gap-3"><Button variant="ghost" asChild><Link href="/" onClick={closeChat}>Back to home</Link></Button>{id && <Button variant="outline" onClick={closeChat}>Sign out</Button>}</div>
    </header>
    <section className={id ? "overflow-hidden rounded-2xl border border-[#dce4d4]" : "rounded-3xl border border-[#dce4d4] bg-white p-6 sm:p-8"}>
      {id ? <ConversationView key={id} id={id} /> : <ContinueConversationForm key={loginVersion} onRecovered={(request) => { activeChat.current = true; setId(request.id); }} />}
    </section>
    {!id && <p className="mt-5 text-sm leading-6 text-[#637365]">Chat opens only after your request is accepted and your details are verified. Previous chats and sign-in details are not restored.</p>}
  </main>;
}
