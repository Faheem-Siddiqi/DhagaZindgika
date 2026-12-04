"use client";
import { useEffect, useState } from "react";
import { action } from "@/lib/api";
import { notify } from "@/lib/toast";
import { ADMIN_EMAIL } from "@/lib/team-policy";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

type Member = { id: string; name: string; email: string; whatsapp: string; designation: string; active: boolean; invitationStatus?: string };
const empty = { name: "", email: "", whatsapp: "", designation: "" };
export function TeamManager() {
  const [members, setMembers] = useState<Member[]>([]);
  const [details, setDetails] = useState(empty);
  const [editing, setEditing] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() { const result = await action("listDoctors"); setMembers(result.doctors); }
  useEffect(() => { let active = true; void action("listDoctors").then(result => { if (active) setMembers(result.doctors); }).catch(notify.error).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  async function run(work: () => Promise<void>) {
    setBusy(true);
    try { await work(); await refresh(); } catch (error) { notify.error(error); } finally { setBusy(false); }
  }
  function emailResult(status?: string) {
    if (status === "sent") notify.success("Invitation email sent. The care-team member can choose their own password.");
    else if (status) notify.info("Account saved, but the invitation email could not be sent. Check email settings and resend the invitation.");
    else notify.success("Care-team details saved.");
  }
  function closeForm() {
    setFormOpen(false);
    setEditing("");
    setDetails(empty);
  }
  return <section className="mx-auto max-w-6xl space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-4xl">Manage care team</h1><p className="mt-3 text-sm text-[#637365]">Invite members, update their details and manage platform access.</p></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy || loading} onClick={() => void run(refresh)}>Refresh team</Button>
        <Button disabled={busy} onClick={() => { setEditing(""); setDetails(empty); setFormOpen(true); }}>Invite member</Button>
      </div>
    </div>
    <div className="overflow-x-auto rounded-2xl border border-[#dfe5d8] bg-white">
      <table className="w-full min-w-[900px] text-left text-sm">
        <caption className="sr-only">Care-team members and account management</caption>
        <thead className="bg-[#f1f4ea] text-[#637365]"><tr>{["Name", "Email", "WhatsApp", "Designation", "Status", "Invitation", "Actions"].map(label => <th key={label} scope="col" className="px-4 py-4 font-medium">{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-[#e5e9e0]">
          {loading ? <tr><td colSpan={7} className="px-4 py-8 text-center text-[#637365]">Loading care team...</td></tr> : !members.length ? <tr><td colSpan={7} className="px-4 py-8 text-center text-[#637365]">No care-team accounts to display.</td></tr> : members.map(member => <tr key={member.id} className="align-top hover:bg-[#f8faf7]">
            <th scope="row" className="px-4 py-4 font-medium">{member.name}{member.email.toLowerCase() === ADMIN_EMAIL && <span className="mt-1 block text-xs font-normal text-[#637365]">Admin &amp; care provider</span>}</th>
            <td className="max-w-60 break-words px-4 py-4">{member.email}</td>
            <td className="whitespace-nowrap px-4 py-4">{member.whatsapp || "Not set"}</td>
            <td className="px-4 py-4">{member.designation || "Not set"}</td>
            <td className="px-4 py-4"><span className={`inline-block rounded-full px-2.5 py-1 text-xs ${member.active ? "bg-[#e8eddf] text-[#395b49]" : "bg-[#f4e9df] text-[#80553a]"}`}>{member.active ? "Active" : "Disabled"}</span></td>
            <td className="px-4 py-4">{member.invitationStatus || "Not set"}</td>
            <td className="px-4 py-4">
              {member.email.toLowerCase() === ADMIN_EMAIL ? <p className="max-w-52 text-xs leading-5 text-[#637365]">Login details are managed in the server environment.</p> : <div className="flex min-w-60 flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={busy} aria-label={`Edit ${member.name}`} onClick={() => { setEditing(member.id); setDetails({ name: member.name, email: member.email, whatsapp: member.whatsapp, designation: member.designation }); setFormOpen(true); }}>Edit</Button>
                <Button size="sm" variant="outline" disabled={busy || !member.active} onClick={() => void run(async () => { const result = await action("manageDoctor", { doctorId: member.id, reset: true }); emailResult(result.emailNotification); })}>Resend invite</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => { await action("manageDoctor", { doctorId: member.id, active: !member.active }); notify.success(member.active ? "Account disabled." : "Account enabled."); })}>{member.active ? "Disable" : "Enable"}</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => setDeleting(member.id)}>Delete</Button>
                {deleting === member.id && <div className="w-full rounded-xl bg-[#f4e9df] p-4"><p className="mb-3 text-sm">Delete {member.name}&apos;s account? Platform access will be removed. Conversation history will be retained.</p><div className="flex gap-2"><Button size="sm" disabled={busy} onClick={() => void run(async () => { await action("manageDoctor", { doctorId: member.id, delete: true }); setDeleting(""); notify.success("Care-team account deleted."); })}>Delete account</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => setDeleting("")}>Cancel</Button></div></div>}
              </div>}
            </td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <Dialog open={formOpen} onOpenChange={open => { if (!busy && !open) closeForm(); }}>
      <DialogContent>
        <DialogHeader>
          <div><DialogTitle className="text-2xl">{editing ? "Edit care-team member" : "Invite a care-team member"}</DialogTitle><DialogDescription className="mt-2 text-sm text-[#637365]">{editing ? "Update the member's details, then save your changes." : "Send a private email link so the member can choose their password."}</DialogDescription></div>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={closeForm} aria-label="Close member form">Close</Button>
        </DialogHeader>
        <form className="overflow-y-auto p-5 sm:p-6" onSubmit={event => { event.preventDefault(); void run(async () => {
          const result = editing ? await action("manageDoctor", { doctorId: editing, details }) : await action("createDoctor", details);
          emailResult(result.emailNotification);
          closeForm();
        }); }}>
          <fieldset disabled={busy} className="space-y-5">
            {([ ["name", "Full name"], ["email", "Email"], ["whatsapp", "WhatsApp number"], ["designation", "Designation"] ] as const).map(([field, label]) => <label key={field} className="block text-sm">{label}<input required={field !== "designation"} type={field === "email" ? "email" : field === "whatsapp" ? "tel" : "text"} maxLength={field === "designation" ? 100 : field === "email" ? 254 : 80} value={details[field]} placeholder={field === "whatsapp" ? "+923001234567" : undefined} onChange={event => setDetails(current => ({ ...current, [field]: event.target.value }))} /></label>)}
            {editing && <p className="text-xs leading-5 text-[#637365]">Changing the email signs the member out and sends a new password setup link to the new address.</p>}
            <div className="flex flex-wrap justify-end gap-3 border-t border-[#dbe3d2] pt-4"><Button type="button" variant="outline" onClick={closeForm}>Cancel</Button><Button type="submit">{busy ? "Saving..." : editing ? "Save changes" : "Send email invitation"}</Button></div>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  </section>;
}
