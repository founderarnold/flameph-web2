import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { memberCards } from "@/lib/people";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { CALL_LOG_COLS, isMissedFor, type CallLog } from "@/lib/call-lines";
import { memberPhotos } from "@/lib/business-card";
import { CallsSeen } from "@/components/messages/CallsSeen";
import { CallHistory } from "@/components/messages/CallHistory";

export const metadata = { title: "Calls", robots: { index: false } };

/**
 * Phase 7 Step 6: the member's call history. Only their own calls (row level security, 0074): who, when, how it ended,
 * how long. No sound or content of a call is ever kept. "Call back" opens the chat, where the Call buttons are.
 */
export default async function CallsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { supabase, user } = await requireUser("/messages/calls");
  const show = (await searchParams).show === "missed" ? "missed" : "all";
  const sw = await myChatSwitches(supabase, user.id);
  const { data } = await supabase.from("calls").select(CALL_LOG_COLS)
    .or(`caller_id.eq.${user.id},callee_id.eq.${user.id}`).order("started_at", { ascending: false }).limit(100);
  const all = (data ?? []) as unknown as CallLog[];
  const missedCount = all.filter((c) => isMissedFor(c, user.id)).length;
  const calls = show === "missed" ? all.filter((c) => isMissedFor(c, user.id)) : all;
  const others = calls.map((c) => (c.caller_id === user.id ? c.callee_id : c.caller_id));
  const [cards, photos] = await Promise.all([memberCards(supabase, others), memberPhotos(supabase, others)]);
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <CallsSeen />
      <Link href="/messages" className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Messages</Link>
      <h1 className="text-2xl font-bold">Calls</h1>
      <p className="text-sm text-muted">Your voice calls on FLAME PH, newest first. Only you and the other person can see a call here. Calls are never recorded.</p>
      {!sw.on.voice_calls && <Notice tone="info">Calls are switched off for you right now. Your past calls still show here.</Notice>}
      <CallHistory calls={calls} me={user.id} show={show} missedCount={missedCount} names={Object.fromEntries(others.map((o) => [o, cards.get(o)?.name ?? "FLAME PH member"]))}
        photos={Object.fromEntries(others.map((o) => [o, photos.get(o) ?? null]))} />
    </div>
  );
}
