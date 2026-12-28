"use client";
// FLAME PH Chat calls, Phase 7 Step 6: ringing on any FLAME PH member page, and "You missed a call".
// - An incoming call shows a card at the top of the screen with Answer and Decline, rings and buzzes (where the phone
//   allows it; same Sounds on/off choice as chat messages). Answer opens the chat and answers there.
// - In the chat of that call the call screen itself rings instead (VoiceCall), so the card is not shown twice.
// - Calls arrive live (row level security: only calls TO this member), with a check every 4 seconds as a safety net.
// - Missed calls since the member last looked show as a small bar with a link to the call history.
//   "Last looked" is a time kept on this phone (no message, no name, no call details are kept).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/browser";
import { RING_SECONDS } from "@/lib/calls";
import { CALLS_CHANGED_EVENT, isMissedFor, type CallLog } from "@/lib/call-lines";
import { CALL_SOUND_READY, TAP_FOR_SOUND, canPlaySound, showCallAlert, startRing, unlockCallSound } from "@/lib/call-sound";

type Ringing = { id: string; conversation_id: string; caller_id: string; started_at: string; name: string; kind?: "voice" | "video" };
const SEEN_KEY = "flame_calls_seen";
const WEEK = 7 * 86400_000;

export function lastSeenCalls(): string {
  try { return localStorage.getItem(SEEN_KEY) ?? new Date(Date.now() - WEEK).toISOString(); } catch { return new Date(Date.now() - WEEK).toISOString(); }
}
export function markCallsSeen() {
  try { localStorage.setItem(SEEN_KEY, new Date().toISOString()); } catch { /* private mode */ }
  window.dispatchEvent(new Event(CALLS_CHANGED_EVENT));
}

/** True once this page may play the ring (after the first tap). */
export function useCallSoundReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(canPlaySound());
    const on = () => setReady(true);
    window.addEventListener(CALL_SOUND_READY, on);
    return () => window.removeEventListener(CALL_SOUND_READY, on);
  }, []);
  return ready;
}

export function IncomingCalls() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const [me, setMe] = useState<string | null>(null);
  const [call, setCall] = useState<Ringing | null>(null);
  const callRef = useRef<Ringing | null>(null);
  callRef.current = call;
  const [missed, setMissed] = useState<{ count: number; name: string } | null>(null);
  const names = useRef(new Map<string, string>());
  const soundReady = useCallSoundReady();

  const nameOf = useCallback(async (id: string) => {
    if (names.current.has(id)) return names.current.get(id)!;
    // The same member card lookup the chat uses (name only).
    const { data } = supabase ? await supabase.rpc("member_cards", { ids: [id] }) : { data: null };
    const n = ((data ?? []) as { id: string; name?: string | null }[]).find((c) => c.id === id)?.name?.trim() || "A FLAME PH member";
    names.current.set(id, n);
    return n;
  }, [supabase]);

  const inThatChat = (conv: string) => pathRef.current === `/messages/${conv}`;

  const consider = useCallback(async (row: Partial<CallLog> & { kind?: string }) => {
    if (!row.id || row.status !== "ringing" || !row.conversation_id || !row.caller_id || !row.started_at) return;
    if (Date.now() - new Date(row.started_at).getTime() > RING_SECONDS * 1000) return;
    if (inThatChat(row.conversation_id) || callRef.current?.id === row.id) return;
    const name = await nameOf(row.caller_id);
    setCall({ id: row.id, conversation_id: row.conversation_id, caller_id: row.caller_id, started_at: row.started_at, name, kind: row.kind === "video" ? "video" : "voice" });
  }, [nameOf]);

  const checkMissed = useCallback(async (who: string) => {
    if (!supabase) return;
    const { data } = await supabase.from("calls").select("id, conversation_id, caller_id, callee_id, status, end_reason, started_at, answered_at, ended_at, duration_seconds")
      .eq("callee_id", who).eq("status", "ended").is("answered_at", null).gt("started_at", lastSeenCalls())
      .order("started_at", { ascending: false }).limit(20);
    const list = ((data ?? []) as CallLog[]).filter((c) => isMissedFor(c, who));
    setMissed(list.length ? { count: list.length, name: await nameOf(list[0].caller_id) } : null);
  }, [supabase, nameOf]);

  // Who is signed in; then listen for calls to them.
  useEffect(() => {
    if (!supabase) return;
    let stop = false;
    let ch: RealtimeChannel | null = null;
    let timer: number | undefined;
    const offUnlock = unlockCallSound();
    void supabase.auth.getSession().then(({ data }) => {
      const id = data.session?.user.id;
      if (stop || !id) return;
      setMe(id);
      supabase.realtime.setAuth(data.session!.access_token);
      ch = supabase.channel(`calls-to:${id}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "calls", filter: `callee_id=eq.${id}` }, (p) => { void consider(p.new as CallLog); })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "calls", filter: `callee_id=eq.${id}` }, (p) => {
          const row = p.new as CallLog;
          if (row.status !== "ringing" && callRef.current?.id === row.id) { setCall(null); void checkMissed(id); }
        })
        .subscribe();
      const look = async () => {
        if (document.visibilityState !== "visible") return;
        const since = new Date(Date.now() - RING_SECONDS * 1000).toISOString();
        const { data: rows } = await supabase.from("calls").select("id, conversation_id, caller_id, status, started_at, kind")
          .eq("callee_id", id).eq("status", "ringing").gt("started_at", since).order("started_at", { ascending: false }).limit(1);
        const row = (rows ?? [])[0] as (Partial<CallLog> & { kind?: string }) | undefined;
        const shown = callRef.current;
        if (shown && shown.id !== row?.id) { setCall(null); void checkMissed(id); }
        if (row) void consider(row);
      };
      void look();
      void checkMissed(id);
      timer = window.setInterval(() => { void look(); }, 4000);
    });
    return () => { stop = true; offUnlock(); if (timer) window.clearInterval(timer); if (ch) void supabase.removeChannel(ch); };
  }, [supabase, consider, checkMissed]);

  // Read the missed calls again when a call changes, and when the page comes back.
  useEffect(() => {
    if (!me) return;
    const again = () => { void checkMissed(me); };
    const onVis = () => { if (document.visibilityState === "visible") again(); };
    window.addEventListener(CALLS_CHANGED_EVENT, again);
    document.addEventListener("visibilitychange", onVis);
    return () => { window.removeEventListener(CALLS_CHANGED_EVENT, again); document.removeEventListener("visibilitychange", onVis); };
  }, [me, checkMissed]);

  // Opening the chat of the ringing call hands it to the call screen there.
  useEffect(() => { if (call && inThatChat(call.conversation_id)) setCall(null); }, [pathname, call]);

  // Ring, buzz, flash the tab title and (in the background, if alerts are allowed) show "Incoming call on FLAME PH".
  useEffect(() => {
    if (!call) return;
    const stop = startRing("incoming");
    const close = showCallAlert(call.id, `/messages/${call.conversation_id}`);
    const title = document.title;
    const flip = window.setInterval(() => { document.title = document.title === title ? `📞 Incoming call · ${call.name}` : title; }, 1000);
    const left = RING_SECONDS * 1000 - (Date.now() - new Date(call.started_at).getTime());
    const end = window.setTimeout(() => setCall(null), Math.max(0, left));
    return () => { stop(); close(); window.clearInterval(flip); window.clearTimeout(end); document.title = title; };
  }, [call]);

  const answer = () => {
    if (!call) return;
    const c = call;
    setCall(null);
    router.push(`/messages/${c.conversation_id}?answer=${c.id}`);
  };
  const decline = () => {
    if (!call || !supabase) return;
    const c = call;
    setCall(null);
    supabase.rpc("end_call", { p_call: c.id, p_reason: null }).then(() => window.dispatchEvent(new Event(CALLS_CHANGED_EVENT)), () => {});
  };

  const showMissed = missed && !call && pathname !== "/messages/calls";
  return (
    <>
      {call && (
        <div role="alertdialog" aria-labelledby="incoming-call-name" aria-describedby="incoming-call-what" data-incoming-call
          className="fixed inset-x-3 top-3 z-[60] mx-auto max-w-md rounded-3xl bg-[#14213d] p-4 text-white shadow-2xl">
          <div className="flex items-center gap-3">
            <div aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-white/10 text-xl font-bold">{call.name.charAt(0).toUpperCase()}</div>
            <div className="min-w-0 flex-1">
              <p id="incoming-call-name" className="truncate text-lg font-bold">{call.name}</p>
              <p id="incoming-call-what" className="text-sm text-white/80">{call.kind === "video" ? "🎥 Incoming video call · camera starts off" : "📞 Incoming voice call"}</p>
              {!soundReady && <p className="text-xs text-white/70" data-tap-for-sound>{TAP_FOR_SOUND}</p>}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button type="button" onClick={decline} aria-label={`Decline call from ${call.name}`}
              className="min-h-14 rounded-full bg-danger text-base font-bold text-white">Decline</button>
            <button type="button" onClick={answer} aria-label={`Answer call from ${call.name}`}
              className="min-h-14 rounded-full bg-ok text-base font-bold text-white">Answer</button>
          </div>
        </div>
      )}
      {showMissed && (
        <div role="status" data-missed-calls
          className="fixed inset-x-3 top-3 z-[55] mx-auto flex max-w-md items-center gap-2 rounded-2xl border border-danger/30 bg-danger-soft p-2 pl-4 text-sm font-semibold text-danger shadow-lg">
          <span aria-hidden>📵</span>
          <span className="min-w-0 flex-1">{missed.count === 1 ? `Missed call from ${missed.name}` : `${missed.count} missed calls`}</span>
          <Link href="/messages/calls" onClick={() => markCallsSeen()} className="inline-flex min-h-11 items-center rounded-full px-3 underline">See</Link>
          <button type="button" onClick={() => { markCallsSeen(); setMissed(null); }} aria-label="Close" className="grid min-h-11 min-w-11 place-items-center">✕</button>
        </div>
      )}
    </>
  );
}
