import { MessageCircle, Paperclip, Send } from "lucide-react";
import { useCareDirectory } from "@/lib/use-care-directory";

export function CareTeamChatPreview() {
  const { people } = useCareDirectory();
  return (
    <section aria-label="Care-team chat preview" className="overflow-hidden rounded-3xl border border-[#dfe5d8] bg-white">
      <div className="border-b border-[#dfe5d8] p-6">
        <p className="text-sm text-[#637365]">Care-team workspace</p>
        <h1 className="mt-2 text-3xl">Team conversations</h1>
        <p className="mt-2 text-sm text-[#637365]">Chat with individual team members or the whole care team.</p>
        <span className="mt-3 inline-block rounded-full bg-[#eef1e7] px-3 py-1 text-xs">UI preview · messaging coming soon</span>
      </div>
      <div className="grid min-h-[480px] md:grid-cols-[280px_1fr]">
        <aside className="space-y-3 border-b border-[#dfe5d8] bg-[#f6f7f1] p-5 md:border-r md:border-b-0">
          <p className="text-xs font-medium uppercase tracking-widest text-[#637365]">Conversations</p>
          <div className="rounded-2xl border border-[#b5c4ac] bg-white p-4">
            <p className="font-medium">All care-team members</p>
            <p className="mt-1 text-xs text-[#637365]">Group conversation</p>
          </div>
          <p className="pt-4 text-xs font-medium uppercase tracking-widest text-[#637365]">Team directory</p>
          {people.map((person) => (
            <div key={person.id} className="flex items-center gap-3 rounded-2xl bg-white p-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e5ecd9] text-sm">{person.fullName.split(" ").map(part => part[0]).slice(0, 2).join("")}</span>
              <div><p className="text-sm font-medium">{person.fullName}</p><p className="text-xs text-[#637365]">{person.designation}</p></div>
            </div>
          ))}
        </aside>
        <div className="flex flex-col">
          <header className="border-b border-[#dfe5d8] p-5"><h2 className="font-medium">All care-team members</h2><p className="mt-1 text-xs text-[#637365]">Internal team chat</p></header>
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <MessageCircle className="mb-4 text-[#718567]" size={36} />
            <h3 className="text-2xl">A space to connect with your team</h3>
            <p className="mt-3 max-w-sm text-sm leading-6 text-[#637365]">Team messages will appear here when messaging is connected.</p>
          </div>
          <div className="border-t border-[#dfe5d8] p-5">
            <div className="flex items-center gap-3 rounded-2xl bg-[#f6f7f1] p-3">
              <button type="button" disabled aria-label="Attach file (coming soon)" className="p-2 opacity-40"><Paperclip size={20} /></button>
              <input disabled aria-label="Team message (coming soon)" placeholder="Write a message to your team…" className="min-w-0 flex-1 border-0 bg-transparent text-sm" />
              <button type="button" disabled aria-label="Send message (coming soon)" className="rounded-xl bg-[#456147] p-3 text-white opacity-40"><Send size={18} /></button>
            </div>
            <p className="mt-2 text-xs text-[#637365]">Preview only. Messages and attachments cannot be sent yet.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
