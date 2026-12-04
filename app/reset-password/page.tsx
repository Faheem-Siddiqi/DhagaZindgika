"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { confirmPasswordReset, verifyPasswordResetCode } from "firebase/auth";
import { isOwnerEmail } from "@/lib/team-policy";
import { auth } from "@/lib/firebase";
import { notify } from "@/lib/toast";
import { Button } from "@/components/ui/button";

export default function ResetPassword() {
  const [state, setState] = useState<"checking" | "ready" | "invalid" | "unavailable" | "done">("checking");
  const [invitation, setInvitation] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("oobCode");
    void (code ? verifyPasswordResetCode(auth, code) : Promise.reject(Object.assign(Error("Missing link"), { code: "auth/invalid-action-code" })))
      .then((email) => { if (isOwnerEmail(email)) throw Object.assign(Error("Owner password is managed in the server environment"), { code: "auth/invalid-action-code" }); if (active) { setInvitation(params.get("invite") === "1"); setState("ready"); } })
      .catch((error) => { if (active) {
        const invalid = ["auth/invalid-action-code", "auth/expired-action-code", "auth/user-disabled", "auth/user-not-found"].includes(error.code);
        setState(invalid ? "invalid" : "unavailable");
        notify.error(invalid ? "This reset link has expired or is no longer valid. Please request a new one." : "We could not check your link. Check your connection and try again.");
      } });
    return () => { active = false; };
  }, [attempt]);
  return <main className="mx-auto max-w-lg px-5 py-12">
    <Link href="/" className="mb-9 block text-2xl">Dhaga</Link>
    <section className="rounded-3xl border border-[#dfe5d8] bg-white p-6 shadow-sm sm:p-9">
      {state === "unavailable" && <div className="mb-6"><h1 className="text-3xl">We could not check your link</h1><p className="mt-4 text-sm leading-7 text-[#637365]">Check your internet connection and try again. Your password has not been changed.</p><Button className="mt-6" onClick={() => { setState("checking"); setAttempt((value) => value + 1); }}>Try again</Button></div>}
      {state !== "unavailable" && <>
      {state === "checking" ? <p role="status">Checking your link...</p> : state === "invalid" ? <><h1 className="text-3xl">Let&apos;s get you a new link</h1><p className="mt-4 text-sm leading-7 text-[#637365]">This link has expired, has already been used, or is not valid. Your password has not been changed by this attempt.</p><Button asChild className="mt-6"><Link href="/forgot-password">Request a new link</Link></Button></> : state === "done" ? <><h1 className="text-3xl">{invitation ? "Your account is ready" : "Your password is updated"}</h1><p role="status" className="mt-4 text-sm leading-7 text-[#637365]">You can now sign in with your new password.</p><Button asChild className="mt-6"><Link href="/staff">Go to sign in</Link></Button></> : <form className="space-y-5" onSubmit={async (event) => {
        event.preventDefault();
        if (password !== confirmation) { notify.error("The passwords do not match. Please enter the same password in both fields."); return; }
        if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) { notify.error("Include uppercase and lowercase letters and a number in your password."); return; }
        setBusy(true);
        try { const code = new URLSearchParams(window.location.search).get("oobCode") || ""; await confirmPasswordReset(auth, code, password); setPassword(""); setConfirmation(""); window.history.replaceState(null, "", "/reset-password"); setState("done"); notify.success("Your password has been updated. Sign in with your new password."); }
        catch (error) { const code = (error as { code?: string }).code; if (code === "auth/expired-action-code" || code === "auth/invalid-action-code") { setState("invalid"); notify.error("This reset link has expired or has already been used. Please request a new link."); } else { notify.error("We could not update your password. Check your connection and try again. Use at least 12 characters, uppercase and lowercase letters, and a number."); } }
        finally { setBusy(false); }
      }}>
        <h1 className="text-3xl">{invitation ? "Join the care team" : "Choose a new password"}</h1>
        <p className="text-sm leading-7 text-[#637365]">Use at least 12 characters, with uppercase and lowercase letters and a number.</p>
        <label className="block text-sm">New password<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2" /></label>
        <label className="block text-sm">Confirm new password<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="mt-2" /></label>
        <Button className="mt-6 w-full" disabled={busy}>{busy ? "Updating password..." : "Update password"}</Button>
      </form>}
      </>}
    </section>
  </main>;
}
