"use client";
import { useState } from "react";
import Link from "next/link";
import { MailCheck, ArrowLeft, Leaf } from "lucide-react";
import { action } from "@/lib/api";
import { notify } from "@/lib/toast";
import { Button } from "@/components/ui/button";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  return <main className="mx-auto max-w-lg px-5 py-10 sm:py-16">
    <Link href="/" className="mb-10 flex items-center gap-2 text-2xl"><Leaf />Dhaga</Link>
    <section className="rounded-3xl border border-[#dfe5d8] bg-white p-6 shadow-sm sm:p-9">
      {confirmation ? <><MailCheck size={36} className="mb-5 text-[#395b49]" /><h1 className="text-3xl">Check your email</h1><p role="status" className="mt-4 text-sm leading-7 text-[#637365]">{confirmation}</p><p className="mt-3 text-sm leading-6 text-[#637365]">Use the newest link. If it has expired or has already been used, request another one.</p><Button className="mt-6" variant="outline" onClick={() => setConfirmation("")}>Use another email</Button></> : <form className="space-y-5" onSubmit={async (event) => {
        event.preventDefault(); setBusy(true);
        try { const result = await action("forgotPassword", { email }); setConfirmation(result.message); notify.success(result.message); }
        catch (error) { notify.error(error); } finally { setBusy(false); }
      }}>
        <h1 className="text-3xl">Forgot your password?</h1>
        <p className="text-sm leading-7 text-[#637365]">Enter the email address you use to sign in. We will send a link to help you choose a new password.</p>
        <label className="block text-sm font-medium">Email address<input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2" /></label>
        <Button disabled={busy} className="w-full">{busy ? "Sending..." : "Send reset link"}</Button>
      </form>}
      <Link href="/staff" className="mt-7 flex items-center gap-2 text-sm underline"><ArrowLeft size={16} />Back to sign in</Link>
    </section>
    <p className="mt-6 text-sm leading-7 text-[#637365]">Started a request without an email account? <Link href="/chat-login" className="font-medium underline">Continue Conversation</Link> using your ticket and private code.</p>
  </main>;
}
