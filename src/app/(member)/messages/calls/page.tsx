import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { Avatar, Notice } from "@/components/ui";
import { memberCards } from "@/lib/people";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { CALL_LOG_COLS, callLineFor, type CallLog } from "@/lib/call-lines";
import { CallsSeen } from "@/components/messages/CallsSeen";

export const metadata = { title: "Calls", robots: { index: false } };

const when = (iso: string) => new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Phase 7 Step 6: the member's call history. Only their own calls (row level security, 0074): who, when, how it ended,
 * how long. No sound or content of a call is ever kept. "Call back" opens the chat, where the Call buttons are.
 */
export default async function CallsPage() {
  const { supabase, user } = await requireUser("/messages/calls");
  const sw = await myChatSwitches(supabase, user.id);
  const { data } = await supabase.from("calls").select(CALL_LOG_COLS)
    .or(`caller_id.eq.${user.id},callee_id.eq.${user.id}`).order("started_at", { ascending: false }).limit(100);
  const calls = (data ?? []) as unknown as CallLog[];
  const cards = await memberCards(supabase, calls.map((c) => (c.caller_id === user.id ? c.callee_id : c.caller_id)));

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <CallsSeen />
      <Link href="/messages" className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Messages</Link>
      <h1 className="text-2xl font-bold">Calls</h1>
      <p className="text-sm text-muted">Your voice calls on FLAME PH, newest first. Only you and the other person can see a call here. Calls are never recorded.</p>
      {!sw.on.voice_calls && <Notice tone="info">Calls are switched off for you right now. Your past calls still show here.</Notice>}
      {calls.length === 0 ? (
        <p className="card p-4 text-sm text-muted">No calls yet. Open a chat and tap 📞 Call.</p>
      ) : (
        <ul className="card divide-y divide-line p-0" aria-label="Call history">
          {calls.map((c) => {
            const other = c.caller_id === user.id ? c.callee_id : c.caller_id;
            const name = cards.get(other)?.name ?? "FLAME PH member";
            const line = callLineFor(c, user.id, name);
            return (
              <li key={c.id} data-call-row={line.tone} className="flex items-center gap-3 px-4 py-3">
                <Avatar name={name} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{name}</p>
                  <p className={`text-sm ${line.tone === "missed" ? "font-semibold text-danger" : "text-muted"}`}>
                    <span aria-hidden>{line.way === "out" ? "↗ " : "↙ "}</span>
                    <span className="sr-only">{line.way === "out" ? "You called. " : "They called. "}</span>
                    {line.text}
                  </p>
                  <p className="text-xs text-muted">{when(c.started_at)}</p>
                </div>
                <Link href={`/messages/${c.conversation_id}#write`} className="inline-flex min-h-12 shrink-0 items-center rounded-full border-2 border-primary px-4 text-sm font-bold text-primary"
                  aria-label={`${line.callBack ? "Call back" : "Open chat with"} ${name}`}>{line.callBack ? "Call back" : "Open chat"}</Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
