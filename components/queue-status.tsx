"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Clock3, RefreshCw, TicketCheck } from "lucide-react";
import { action } from "@/lib/api";
import { notify } from "@/lib/toast";
import { en } from "@/lib/strings";
import { Button } from "./ui/button";

type Queue = { ahead?: number; ticketNumber?: number; position?: number | null; waiting: number; active: number; latestOpenedTicket?: number | null; requestStatus?: keyof typeof en.status };
const ticketLabel = (ticket: number) => `#${String(ticket).padStart(4, "0")}`;

export function QueueStatus({ recipientId, id, status, trackingToken }: { recipientId?: string; id?: string; status?: string; trackingToken?: string }) {
  const key = trackingToken || id || recipientId || "team";
  const [snapshot, setSnapshot] = useState<{ key: string; data: Queue; updatedAt: Date }>();
  const [error, setError] = useState<{ key: string; message: string }>();
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const queue = snapshot?.key === key ? snapshot.data : undefined;
  const currentStatus = status || queue?.requestStatus || "pending";
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let reportedFailure = false;
    async function update() {
      if (inFlight) return;
      inFlight = true;
      try {
        const result = await action(trackingToken ? "trackingStatus" : id ? "queue" : "availability", trackingToken ? { trackingToken } : id ? { id } : { recipientId: recipientId || "team" });
        if (active) { setSnapshot({ key, data: result, updatedAt: new Date() }); setError(undefined); reportedFailure = false; }
      } catch {
        if (active) {
          const message = id ? "We could not refresh the queue. Your request is still saved. We will try again automatically." : "We could not load queue progress. We will try again automatically. You can also use Refresh.";
          setError({ key, message });
          if (!reportedFailure) notify.error(message);
          reportedFailure = true;
        }
      } finally { inFlight = false; if (active) setBusy(false); }
    }
    void update();
    const timer = setInterval(() => { if (document.visibilityState === "visible") void update(); }, 15000);
    const onVisible = () => { if (document.visibilityState === "visible") void update(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [id, recipientId, key, status, refresh, trackingToken]);

  return <section aria-label={id ? "Your request and queue progress" : "Care-team queue progress"} className="rounded-2xl border border-[#dce6ed] bg-white p-4 shadow-sm sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 text-lg font-semibold"><Clock3 size={19} className="text-[#0a66c2]" />{id || trackingToken ? "Your request at a glance" : "Before you send your request"}</h3>
      <Button type="button" size="sm" variant="ghost" disabled={busy} aria-label="Refresh queue information" onClick={() => { setBusy(true); setRefresh((value) => value + 1); }}><RefreshCw size={15} className={busy ? "animate-spin" : ""} />Refresh</Button>
    </div>
    {queue ? <>
      {(id || trackingToken) && <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#edf6ff] p-4 text-[#164976]" aria-live="polite" aria-atomic="true">
        <div><p className="text-xs">{currentStatus === "pending" || currentStatus === "declined" ? "Ticket number" : "Your ticket"}</p><p className="mt-1 font-mono text-lg font-semibold">{currentStatus === "pending" || currentStatus === "declined" ? "Assigned only after acceptance" : queue.ticketNumber ? ticketLabel(queue.ticketNumber) : "Not available"}</p></div>
        <div><p className="text-xs">Current status</p><p className="mt-1 font-semibold">{en.status[currentStatus as keyof typeof en.status] || "Requested"}</p></div>
        <div className="col-span-2 border-t border-[#cfdfed] pt-3"><p className="text-xl font-semibold">{currentStatus === "pending" ? `You are at queue position ${queue.position ?? (queue.ahead ?? 0) + 1}` : currentStatus === "accepted" ? "Your conversation is ready" : "Your request is no longer waiting"}</p><p className="mt-2 text-xs leading-6">{currentStatus === "pending" ? queue.ahead === 0 ? "You are next in line for review." : `${queue.ahead ?? 0} request(s) ahead of you. We will update this as the care team responds.` : currentStatus === "accepted" ? "Sign in to chat with your care provider. Your messages are never shown on this tracking screen." : "This tracking screen does not show personal details or messages."}</p></div>
      </div>}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-[#f6f8f5] p-3"><p className="text-xs text-[#637365]">Requests waiting</p><p className="mt-1 text-2xl font-semibold tabular-nums">{queue.waiting}</p></div>
        <div className="rounded-xl bg-[#f6f8f5] p-3"><p className="text-xs text-[#637365]">Open conversations</p><p className="mt-1 text-2xl font-semibold tabular-nums">{queue.active}</p></div>
      </div>
      <div className="mt-3 flex gap-3 rounded-xl border border-[#e4e9df] p-3"><TicketCheck size={20} className="mt-0.5 shrink-0 text-[#395b49]" /><div><p className="text-xs text-[#637365]">Most recently opened ticket</p><p className="mt-1 font-mono font-semibold">{queue.latestOpenedTicket ? ticketLabel(queue.latestOpenedTicket) : "No recent ticket number available"}</p></div></div>
    </> : <p role="status" className="mt-4 text-sm text-[#637365]">{error?.key === key ? "Queue information is temporarily unavailable." : "Checking the queue..."}</p>}
    <p className="mt-4 text-xs leading-6 text-[#637365]">{error?.key === key ? error.message : "Updates automatically every 15 seconds. Queue order is an estimate; urgent needs may be reviewed sooner. Only ticket numbers and totals are shown."}</p>
    {trackingToken && currentStatus === "accepted" && <Button asChild className="mt-4"><Link href="/chat-login">Sign in to chat</Link></Button>}
    {snapshot?.key === key && <p className="mt-1 text-[11px] text-[#637365]">Last updated {snapshot.updatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>}
  </section>;
}
