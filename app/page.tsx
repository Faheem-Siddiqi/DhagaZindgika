"use client";
import { ContinueConversationForm } from "@/components/continue-conversation-form";
import { notify } from "@/lib/toast";
import { FeedbackToast } from "@/components/feedback-toast";
import { EmailNotice } from "@/components/email-notice";
import { chatStrings as cs } from "@/lib/chat-strings";
import { requestCategories } from "@/lib/request-options";
import { careTeamDirectory } from "@/lib/care-team-directory";
import { QueueStatus } from "@/components/queue-status";

import { useEffect, useState } from "react";

import Link from "next/link";

import {
  signInAnonymously,
  signOut,
} from "firebase/auth";

import {
  Heart,
  ShieldCheck,
  Mic,
  MessageCircle,
  Flower2,
  LockKeyhole,
  Copy,
  Check,
  Leaf,
} from "lucide-react";

import { auth } from "@/lib/firebase";

import { action } from "@/lib/api";

import { en as s } from "@/lib/strings";

import { Button } from "@/components/ui/button";

import { Recorder } from "@/components/recorder";


import { sendVoice } from "@/lib/attachments";
import { storageEnabled } from "@/lib/features";
import { WellnessActivities } from "@/components/wellness-activities";

export default function Home() {
  const people = careTeamDirectory;
  const directoryReady = true;
  const [view, setView] = useState("home"),
    [text, setText] = useState(""),
    [category, setCategory] = useState<string>("General support"),
    [voice, setVoice] = useState<Blob | null>(null),
    [ticketNumber, setTicketNumber] = useState<number>(),
    [savedCode, setSavedCode] = useState(""),
    [id, setId] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [copied, setCopied] = useState(false);

  const [employeeCode, setEmployeeCode] = useState(""),
    [whatsapp, setWhatsapp] = useState(""),
    [recipientId, setRecipientId] = useState("team"),
    [notifications, setNotifications] = useState<string>();
  function leavePrivateView() {
    setId(""); setSavedCode(""); setTicketNumber(undefined); setEmployeeCode(""); setWhatsapp("");
    setText(""); setVoice(null); setNotifications(undefined); setCopied(false); setError(""); setView("home");
    if (id) void signOut(auth).catch((error) => notify.error(error));
  }


  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [view]);
  async function submit() {
    setBusy(true);
    setError("");
    try {

        await signOut(auth);
        await signInAnonymously(auth);
        const r = await action("create", {
          text,
          employeeCode,
          whatsapp,
          recipientId,
          category,
          voice: storageEnabled && !!voice,
        });
        setId(r.id);
        setSavedCode(r.code);
        setTicketNumber(r.ticketNumber);
        setNotifications(r.emailNotification);
        setView("conversation");
        if (storageEnabled && voice)
          try {
            await sendVoice(r.id, voice);
          } catch {
            setError(s.voiceFailed);
          }
        return;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen">
      <header className="max-w-7xl mx-auto flex items-center justify-between px-6 md:px-12 py-7">
        <Link
          href="/"
          onClick={leavePrivateView}
          className="flex items-center gap-3"
          aria-label={s.homeLabel}
        >
          <div className="w-11 h-11 rounded-full border border-[#afbea1] flex items-center justify-center">
            <Leaf size={24} strokeWidth={1.4} />
          </div>
          <span className="serif text-3xl">
            {s.brand} <span className="text-xl text-[#708067]">{s.urdu}</span>
          </span>
        </Link>
        <div className="flex items-center gap-4">
          <span className="hidden md:block text-sm text-[#6f786c]">
            {s.tagline}
          </span>
          <Link
            href="/staff"
            className="text-sm border rounded-full px-4 py-2 border-[#dce1d6]"
          >
            {s.staff}
          </Link>
        </div>
      </header>

      {view === "home" ? (
        <main className="fade">
          <section className="max-w-7xl mx-auto px-6 md:px-12 pt-10 pb-16 md:pt-16 md:pb-24 grid md:grid-cols-[1.1fr_1fr] gap-12 items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#eaf0e3] px-4 py-2 text-xs tracking-[.12em] mb-7">
                <span className="w-1.5 h-1.5 bg-[#6d895c] rounded-full" />
                {s.secure}
              </div>
              <h1 className="text-5xl md:text-[70px] leading-[1.08] tracking-[-.035em] max-w-xl">
                {s.heroStart} <em className="text-[#7c8d66]">{s.heroEnd}</em>
              </h1>
              <p className="text-lg leading-8 text-[#6c756a] max-w-lg mt-7 mb-8">
                {s.intro}
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <Button
                  className="min-h-14"
                  onClick={() => {
                    setView("new");
                    setError("");
                  }}
                >
                  <MessageCircle size={20} />
                  {s.start}
                </Button>
                <Button
                  variant="outline"
                  className="min-h-14"
                  onClick={() => {
                    setView("resume");
                    setError("");
                  }}
                >
                  {s.resume}
                </Button>
              </div>
              <p className="mt-5 text-sm text-[#7c8476] flex items-center gap-2">
                <LockKeyhole size={14} />
                {s.noJudgement}
              </p>
            </div>
            <div className="relative rounded-[48%_48%_42%_42%] bg-[#e9ecde] min-h-[420px] md:min-h-[490px] flex items-center justify-center overflow-hidden">
              <div className="absolute w-72 h-72 rounded-full bg-[#f3e9d8] blur-2xl -right-12 top-3" />
              <div className="thread" />
              <div className="thread" />
              <div className="thread" />
              <div className="relative text-center bg-[#faf9f0]/90 border border-white shadow-[0_20px_80px_#66735015] rounded-[90px] px-12 py-16 rotate-[-6deg]">
                <Flower2
                  size={76}
                  strokeWidth={0.8}
                  className="mx-auto text-[#809370] mb-5"
                />
                <p className="serif text-3xl leading-tight">
                  {s.breathe}
                  <br />
                  to <em>breathe.</em>
                </p>
                <div className="w-10 h-px bg-[#a5b194] mx-auto my-5" />
                <p className="text-sm text-[#78816f]">{s.matter}</p>
              </div>
              <span className="absolute bottom-10 right-8 bg-[#f4e3d7] rounded-full p-5 rotate-12">
                <Heart size={26} strokeWidth={1.2} />
              </span>
            </div>
          </section>
          <section className="border-y border-[#e4e6dc] bg-[#f1f3eb] py-10">
            <div className="max-w-7xl mx-auto px-6 md:px-12 grid md:grid-cols-3 gap-9">
              {[
                [ShieldCheck, s.private, s.privateBody],
                [Heart, s.free, s.freeBody],
                [Mic, s.pace, storageEnabled ? s.paceBody : s.textPaceBody],
              ].map(([Icon, title, body]) => {
                const I = Icon as typeof Heart;
                return (
                  <div key={title as string} className="flex items-start gap-4">
                    <div className="rounded-2xl bg-[#e1e8d8] p-3">
                      <I size={24} strokeWidth={1.4} />
                    </div>
                    <div>
                      <h2 className="text-xl mb-2">{title as string}</h2>
                      <p className="text-sm text-[#70796b] leading-6 max-w-xs">
                        {body as string}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
          <WellnessActivities />
          <section className="max-w-6xl mx-auto py-16 px-6 text-center">
            <p className="text-xs tracking-[.16em] text-[#78816f] mb-4">
              WHEN YOU’RE READY
            </p>
            <h2 className="text-4xl mb-10">{s.how}</h2>
            <div className="grid md:grid-cols-3 gap-6">
              {[s.step1, s.step2, s.step3].map((t, i) => (
                <div
                  key={t}
                  className="rounded-3xl p-7 bg-white border border-[#e8e9e1]"
                >
                  <span
                    className={`inline-flex w-12 h-12 rounded-full items-center justify-center mb-4 ${i === 0 ? "bg-[#eee8f2]" : i === 1 ? "bg-[#f6e7db]" : "bg-[#e5ecd9]"}`}
                  >
                    {i === 0 ? (
                      <MessageCircle size={23} />
                    ) : i === 1 ? (
                      <Heart size={23} />
                    ) : (
                      <Flower2 size={23} />
                    )}
                  </span>
                  <h3 className="text-xl">{t}</h3>
                </div>
              ))}
            </div>
          </section>
        </main>
      ) : (
        <main className="max-w-3xl mx-auto p-6 md:p-10 fade">
          <Button
            variant="ghost"
            onClick={() => {
              leavePrivateView();
            }}
          >
            {s.back}
          </Button>

          <div className="rounded-[32px] border border-[#e0e5d9] bg-[#f4f5ee] p-6 md:p-10 mt-5">
            {view === "conversation" ? (
              <>
                <EmailNotice status={notifications} />
                {savedCode && (
                  <div className="bg-[#eee8f2] rounded-2xl p-6 mb-8">
                    <h2 className="text-xl">Save your request details</h2>
                    {ticketNumber && <p className="mt-3 text-sm">Your ticket: <strong className="font-mono">#{String(ticketNumber).padStart(4, "0")}</strong></p>}
                    <p className="mt-3 text-sm">Private access code</p>
                    <div className="flex items-center gap-4 my-3">
                      <strong className="text-3xl tracking-[.2em]">
                        {savedCode}
                      </strong>
                      <Button
                        variant="ghost"
                        aria-label={s.copy}
                        onClick={async () => {
                          try { await navigator.clipboard.writeText(savedCode); setCopied(true); notify.success("Your private token has been copied."); }
                          catch { setError("Please copy the token manually; clipboard access is unavailable."); }
                        }}
                      >
                        {copied ? <Check size={20} /> : <Copy size={20} />}
                      </Button>
                    </div>
                    <p className="text-sm leading-6">{s.saveCode}</p>
                  </div>
                )}
                <QueueStatus id={id} /><p className="mt-4 text-sm leading-6 text-[#637365]">Your message is saved privately. To check progress later, use Track your request. Accepted conversations can only be opened by signing in to chat.</p><Button asChild className="mt-4" variant="outline"><Link href="/chat-login" onClick={leavePrivateView}>Chat sign in</Link></Button>
              </>
            ) : view === "resume" ? (
              <ContinueConversationForm mode="track" />
            ) : (
              <form
                className="space-y-6"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
              >
                <Flower2 size={38} strokeWidth={1.2} />
                <h1 className="text-4xl">
                  {s.newRequest}
                </h1>
                <p className="text-[#6b7667]">
                  {s.prompt}
                </p>
                {view === "new" && <div className="rounded-2xl border border-[#dce6ed] bg-[#f0f7fc] p-4 text-sm leading-6 text-[#34536a]"><p className="font-medium">Your request, one step at a time</p><p className="mt-1">Choose a care-team member, select a category and share your message. You’ll receive a private token and a queue position while the care team reviews your request.</p></div>}
                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="block text-sm">
                    {cs.employeeCode}
                    <input
                      autoComplete="off"
                      required
                      maxLength={30}
                      pattern="[A-Za-z0-9-]{2,30}"
                      value={employeeCode}
                      onChange={(e) =>
                        setEmployeeCode(e.target.value.toUpperCase())
                      }
                    />
                  </label>
                  <label className="block text-sm">
                    {cs.phone}
                    <input
                      type="tel"
                      autoComplete="tel"
                      required
                      placeholder="+923001234567"
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                    />
                  </label>
                </div>
                <p className="text-xs leading-5 text-[#637365]">
                  {cs.employeeHint} {cs.phoneHint}
                </p>
                {view === "new" && (
                  <>
                    <label className="block text-sm">
                      {cs.sendTo}
                      <select
                        className="w-full mt-2 rounded-xl border border-[#d7ded4] bg-white p-3"
                        value={recipientId}
                        onChange={(e) => setRecipientId(e.target.value)}
                      >
                        <option value="team">{cs.wholeTeam}</option>
                        {people.map((person) => (
                          <option key={person.id} value={person.id}>
                            {person.fullName}
                            {person.designation ? ` — ${person.designation}` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    {!directoryReady ? (
                      <p>{cs.directoryLoading}</p>
                    ) : !people.length ? (
                      <p role="status">{cs.directoryEmpty}</p>
                    ) : (
                      <QueueStatus
                        key={recipientId}
                        recipientId={recipientId}
                      />
                    )}
                    <p className="text-xs leading-5 text-[#637365]">
                      {cs.privacy}
                    </p>
                  </>
                )}

                  <>
                    <label className="block text-sm font-medium">Request category
                      <select value={category} onChange={(e) => setCategory(e.target.value)} className="mt-2 w-full rounded-xl border border-[#d7ded4] bg-white p-3">
                        {requestCategories.map((item) => <option key={item}>{item}</option>)}
                      </select>
                    </label>
                    <textarea
                      aria-label={s.prompt}
                      placeholder={s.placeholder}
                      maxLength={6000}
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                    />
                    {storageEnabled && <Recorder onChange={setVoice} />}
                  </>

                <Button
                  disabled={
                    busy ||
                    (view === "new" &&
                      (!people.length || (!text.trim() && !voice)))
                  }
                >
                  {busy
                    ? "Please wait…"
                    : s.submit}
                </Button>
              </form>
            )}
            {error && <FeedbackToast key={error} message={error} />}
            {error === s.activeEmployeeRequest && <Button className="mt-4" variant="outline" onClick={() => { setError(""); setView("resume"); }}>Continue your existing request</Button>}
          </div>
        </main>
      )}

      <footer className="max-w-7xl mx-auto px-6 md:px-12 py-8 border-t border-[#e5e7dd] text-center">
        <p className="serif text-xl mb-4">{s.footer}</p>
        <p className="text-[11px] tracking-[.12em] text-[#7c8476]">
          {s.company}
        </p>
        <p className="text-xs text-[#7c8476] max-w-2xl mx-auto mt-5 leading-5">
          {s.urgent}
        </p>
        {process.env.NEXT_PUBLIC_USE_EMULATORS === "true" && (
          <p className="text-xs mt-4 text-[#7c8476]">{s.demo}</p>
        )}
      </footer>
    </div>
  );
}
