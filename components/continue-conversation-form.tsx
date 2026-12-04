"use client";
import { useState } from "react";
import { QueueStatus } from "./queue-status";
import { signInWithCustomToken, setPersistence, inMemoryPersistence } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { action } from "@/lib/api";
import { notify } from "@/lib/toast";
import { Button } from "./ui/button";
import { LockKeyhole } from "lucide-react";

export function ContinueConversationForm({ onRecovered, mode = "login" }: { mode?: "track" | "login"; onRecovered?: (request: { id: string; code: string; ticketNumber?: number }) => void }) {
  const [trackingToken, setTrackingToken] = useState("");
  const [phone, setPhone] = useState("");
  const [ticket, setTicket] = useState("");
  const [employeeCode, setEmployeeCode] = useState("");
  const [code, setCode] = useState("");
  const [legacy, setLegacy] = useState(false);
  const [busy, setBusy] = useState(false);
  if (trackingToken) return <div className="space-y-5"><QueueStatus trackingToken={trackingToken} /><p className="text-xs leading-6 text-[#637365]">Only your request status is shown here. Personal details and messages stay hidden.</p><Button variant="outline" onClick={() => { setTrackingToken(""); setPhone(""); setTicket(""); setEmployeeCode(""); setCode(""); }}>Back to search</Button></div>;
  return <form className="space-y-5" onSubmit={async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      const result = await action(mode === "track" ? "track" : "recover", { whatsapp: phone, ticketNumber: legacy ? undefined : ticket, employeeCode, code });
      if (mode === "track") { setPhone(""); setTicket(""); setEmployeeCode(""); setCode(""); setTrackingToken(result.trackingToken); return; }
      await setPersistence(auth, inMemoryPersistence);
      await signInWithCustomToken(auth, result.token);
      onRecovered?.({ id: result.id, code, ticketNumber: result.ticketNumber });
      notify.success("You are signed in to your accepted conversation.");
    } catch (error) { notify.error(error); } finally { setBusy(false); }
  }}>
    <div><p className="mb-2 text-xs font-medium uppercase tracking-widest text-[#637365]">{mode === "track" ? "Check your request privately" : "Sign in to an accepted chat"}</p><h1 className="text-3xl sm:text-4xl">{mode === "track" ? "Track your request" : "Chat sign in"}</h1><p className="mt-3 text-sm leading-7 text-[#637365]">Use the details you saved when you sent your request. You do not need to send another request.</p></div>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block text-sm font-medium">Registered phone number<input required type="tel" autoComplete="tel" placeholder="+923001234567" value={phone} onChange={(event) => setPhone(event.target.value)} className="mt-2" /></label>
      <label className="block text-sm font-medium">Ticket number<input required={!legacy} disabled={legacy} inputMode="numeric" pattern="[0-9]{1,12}" maxLength={12} placeholder="e.g. 0012" value={ticket} onChange={(event) => setTicket(event.target.value.replace(/\D/g, ""))} className="mt-2 disabled:opacity-40" /></label>
    </div>
    <label className="flex items-start gap-2 text-xs text-[#637365]"><input type="checkbox" checked={legacy} onChange={(event) => setLegacy(event.target.checked)} className="mt-0.5" />My older request does not have a ticket number</label>
    <div className="rounded-2xl border border-[#dce6ed] bg-[#f5f9fc] p-4 sm:p-5">
      <p className="mb-4 flex items-center gap-2 text-sm font-medium"><LockKeyhole size={17} />A quick privacy check</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">Employee code<input required autoComplete="off" maxLength={30} pattern="[A-Za-z0-9-]{2,30}" value={employeeCode} onChange={(event) => setEmployeeCode(event.target.value.toUpperCase())} className="mt-2" /></label>
        <label className="block text-sm">Private access code<input required autoComplete="off" autoCapitalize="characters" maxLength={8} pattern="([A-Za-z0-9]{6}|[0-9]{8})" placeholder="e.g. A7K2P9" value={code} onChange={(event) => setCode(event.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase())} className="mt-2 font-mono tracking-widest" /></label>
      </div>
      <p className="mt-3 text-xs leading-6 text-[#637365]">Use your six-character code, or an older eight-digit code. Your ticket number alone cannot open a conversation.</p>
    </div>
    <Button disabled={busy} className="w-full sm:w-auto">{busy ? "Finding your request..." : mode === "track" ? "Check request status" : "Sign in to chat"}</Button>
  </form>;
}
