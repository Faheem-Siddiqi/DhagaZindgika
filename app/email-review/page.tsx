"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { notify } from "@/lib/toast";

type Preview = { available: boolean; employeeCode?: string; phone?: string; category?: string; message?: string; status?: string };

export default function EmailReview() {
  const [token, setToken] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [status, setStatus] = useState<"accepted" | "declined">("accepted");
  const [remarks, setRemarks] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ message: string; changed: boolean }>();
  useEffect(() => {
    let active = true;
    const hide = () => { active = false; setToken(""); setPreview(undefined); setRemarks(""); setError("Open the review link again from your email, or sign in to Dhaga."); };
    window.addEventListener("pagehide", hide);
    const params = new URLSearchParams(window.location.hash.slice(1));
    const value = params.get("token") || "";
    void fetch("/api/email-review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: value, action: "preview" }) })
      .then(async (response) => { const result = await response.json(); if (!response.ok) throw Error(result.error); if (active) { setToken(value); setPreview(result); setStatus(params.get("decision") === "declined" ? "declined" : "accepted"); window.history.replaceState(null, "", "/email-review"); } })
      .catch((error) => { if (active) { setError(error.message || "This link is unavailable. Please sign in to Dhaga."); notify.error(error); } });
    return () => { active = false; window.removeEventListener("pagehide", hide); };
  }, []);
  return <main className="mx-auto max-w-2xl px-5 py-10"><Link href="/" className="text-3xl">Dhaga</Link><p className="mt-1 text-sm text-[#637365]">Dhaga Zindgi ka</p><section className="mt-7 rounded-3xl border border-[#dfe5d8] bg-white p-6 sm:p-8">
    {done ? <><h1 className="text-3xl">{done.changed ? "Decision saved" : "Already reviewed"}</h1><p role="status" className="mt-4">{done.message}</p><p className="mt-3 text-sm text-[#637365]">{done.changed ? "The request status has been updated." : "No changes were made."}</p></> : error ? <><h1 className="text-3xl">Review unavailable</h1><p className="mt-4 text-sm leading-7">{error}</p></> : !preview ? <p role="status">Loading your request...</p> : !preview.available ? <><h1 className="text-3xl">This request has already been reviewed</h1><p className="mt-4 text-sm">No changes were made. Sign in to Dhaga to see the current request.</p></> : <form className="space-y-5" onSubmit={async (event) => {
      event.preventDefault(); setBusy(true);
      try { const response = await fetch("/api/email-review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, action: "submit", status, remarks }) }); const result = await response.json(); if (!response.ok) throw Error(result.error); setDone({ changed: Boolean(result.changed), message: result.changed ? `The request has been ${result.status === "accepted" ? "accepted" : "rejected"}.` : "This request was already reviewed. Your existing decision has not been changed." }); setToken(""); setPreview(undefined); setRemarks(""); if (result.changed) notify.success("Request status updated."); else notify.info("This request was already reviewed. No changes were made."); }
      catch (error) { notify.error(error); } finally { setBusy(false); }
    }}><h1 className="text-3xl">Review care request</h1><p className="text-sm leading-7 text-[#637365]">Check the details, add remarks and confirm your decision.</p>
      <dl className="grid gap-4 rounded-2xl bg-[#f4f7f2] p-4 text-sm sm:grid-cols-2"><div><dt className="text-[#637365]">Employee ID</dt><dd className="mt-1 font-medium">{preview.employeeCode}</dd></div><div><dt className="text-[#637365]">Contact number</dt><dd className="mt-1 font-medium">{preview.phone}</dd></div><div><dt className="text-[#637365]">Category</dt><dd className="mt-1">{preview.category}</dd></div><div className="sm:col-span-2"><dt className="text-[#637365]">Message</dt><dd className="mt-2 whitespace-pre-wrap break-words leading-7">{preview.message}</dd></div></dl>
      <label className="block text-sm font-medium">Decision<select value={status} onChange={(event) => setStatus(event.target.value as "accepted" | "declined")} className="mt-2 w-full rounded-xl border p-3"><option value="accepted">Accept request</option><option value="declined">Reject request</option></select></label>
      <label className="block text-sm font-medium">Remarks {status === "declined" ? "(required)" : "(optional)"}<textarea className="mt-2" required={status === "declined"} maxLength={2000} value={remarks} onChange={(event) => setRemarks(event.target.value)} placeholder={status === "declined" ? "Explain why the request is being rejected." : "Add a note for this request, if needed."} /></label>
      <Button disabled={busy}>{busy ? "Saving..." : status === "accepted" ? "Confirm acceptance" : "Confirm rejection"}</Button>
    </form>}
    <Link href="/staff" className="mt-7 inline-block text-sm font-medium underline">Care-team sign in</Link>
  </section></main>;
}
