"use client";
// FLAME PH Chat calls, Phase 7 Step 5: a one-to-one VOICE call from a chat.
// - The phone icon sits in the chat header (one-to-one chats only). Voice only: the camera is never asked for.
// - The microphone is asked for only when the person taps Call or Answer, and fully stops when the call ends
//   (every track stopped, the connection closed), also when they leave the page.
// - Phone to phone ("direct") first. A public STUN address helps the phones find each other. Step 7: when the "Call
//   helper" switch is on for this person, each phone also gets a short-lived helper pass from our server (only for a
//   real, allowed call, and only under the monthly cap). The phones try every way at once and keep the best: phone to
//   phone wins whenever it works, the helper (relay) is only used when it doesn't. The chosen way is recorded as the word
//   "direct" or "relay" (never an address). If the phones still can't connect, the call ends with "couldn't connect"
//   and the chat keeps working.
// - Every step goes through the database (0076: start_call, send_call_signal, answer_call, end_call), which checks the
//   0075 rules each time. The handshake notes arrive live, with a check every second as a safety net.
// - A second, labelled Call button sits next to Send (CallNearSend below). It only asks this call box to start a call.
// - Step 5 rings only while the other person has this chat open. Ringing anywhere on the site, the ring sound, missed
//   call lines and call history come in Step 6.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { setActiveCall } from "@/lib/call-dock";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/browser";
import { TAP_FOR_SOUND, showCallAlert, startRing, unlockCallSound } from "@/lib/call-sound";
import { useCallSoundReady } from "@/components/messages/IncomingCalls";
import { CALLS_CHANGED_EVENT } from "@/lib/call-lines";
import { CallHelpCard } from "@/components/messages/CallHelpCard";
import { useChatT } from "@/components/messages/ChatLanguage";
import { blockAfterMic, blockBefore, helpLang, isInAppBrowser, isNetworkError, readAbilities, type CallBlock } from "@/lib/call-help";
import { RELAY_PASS_WAIT_MS, wentThroughHelper, type RelayPass } from "@/lib/call-relay";
import {
  CALL_END_TEXT, CALL_MEDIA, CALL_PHASE_TEXT, CONNECT_SECONDS, DIRECT_ICE_SERVERS, GATHER_MS, GATHER_WITH_HELPER_MS,
  LOST_SECONDS, MIC_HINT_SECONDS, MIC_WAIT_HINT, OFFER_WAIT_SECONDS, RING_SECONDS, callClock, callDeniedText, callErrorText, micErrorEnd, START_CALL_EVENT, type CallEnd, type CallPhase, type StartCallDetail,
} from "@/lib/calls";

type Phase = CallPhase | "idle";
type CallRow = { id: string; caller_id: string; callee_id: string; status: "ringing" | "connected" | "ended"; end_reason: string | null; started_at: string };
type Signal = { id: number; sender_id: string; kind: "ringing" | "offer" | "answer" | "ice"; payload: { type?: RTCSdpType; sdp?: string } | null };

const END_EXTRA = {
  missed: "You missed a call. You can call back.", you_declined: "Call declined.",
  helper_paused: "The call couldn't connect. The call helper is paused until next month. Your chat still works.",
  helper_safe: "The call couldn't connect. The call helper is paused for now, to be safe. Your chat still works.",
} as const;
type EndNote = CallEnd | keyof typeof END_EXTRA;
const endText = (e: EndNote) => (e in END_EXTRA ? END_EXTRA[e as keyof typeof END_EXTRA] : CALL_END_TEXT[e as CallEnd]);

export function PhoneIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
    </svg>
  );
}

/** Wait until the phone has found its network routes (or a few seconds), so one note carries them all. With a helper
 *  pass it waits longer, so the helper's routes are in the note too. */
function gathered(pc: RTCPeerConnection, ms: number): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((done) => {
    const t = window.setTimeout(finish, ms);
    function finish() { window.clearTimeout(t); pc.removeEventListener("icegatheringstatechange", check); done(); }
    function check() { if (pc.iceGatheringState === "complete") finish(); }
    pc.addEventListener("icegatheringstatechange", check);
  });
}

/** Tell the chat lines and the call history to read the calls again. */
const callsChanged = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(CALLS_CHANGED_EVENT)); };

/**
 * Step 6: ask the server to alert the other person's phone (only phones where they turned FLAME PH alerts on).
 * The alert says only "Incoming call on FLAME PH" or "Missed call on FLAME PH". The server checks that this member
 * really is the caller of this call, with the member's own sign-in.
 */
/** Admins can test their own call through the helper: localStorage flame_call_test_relay = "1" (the server checks). */
const testRelay = () => { try { return window.localStorage.getItem("flame_call_test_relay") === "1"; } catch { return false; } };

/** Ask our server for a short-lived helper pass for this call. null = phone to phone only. Waits at most 2.5 s. */
async function relayPass(callId: string): Promise<{ pass: RelayPass | null; code: string | null }> {
  try {
    const res = await fetch(`/api/calls/relay-pass${testRelay() ? "?test=relay" : ""}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ call: callId }),
      cache: "no-store", signal: AbortSignal.timeout(RELAY_PASS_WAIT_MS),
    });
    const j = (await res.json().catch(() => null)) as (RelayPass & { ok?: boolean; code?: string }) | null;
    if (!res.ok || !j?.ok || !Array.isArray(j.iceServers)) return { pass: null, code: j?.code ?? null };
    return { pass: { iceServers: j.iceServers, ttl: j.ttl, username: j.username ?? null, forceRelay: Boolean(j.forceRelay) }, code: null };
  } catch { return { pass: null, code: "timeout" }; }
}

/** Cancel the helper pass once the call is over (it still runs out by itself later). */
function revokePass(callId: string, username: string) {
  void fetch("/api/calls/relay-pass", {
    method: "POST", headers: { "content-type": "application/json" }, keepalive: true,
    body: JSON.stringify({ call: callId, done: true, username }),
  }).catch(() => {});
}

function alertOther(callId: string, kind: "ring" | "missed") {
  void fetch("/api/calls/alert", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ call: callId, kind }) }).catch(() => {});
}

export function VoiceCall({ conversationId, me, otherName, permission, relayOn = false, helpOn = false, docked = false }: {
  conversationId: string; me: string; otherName: string;
  /** Step 11: this box lives in the site frame (CallDock), so the call goes on while pages change. The phone icon at
   *  the top of the chat is drawn by the chat page (CallSlotButton); notes float at the top of the screen. */
  docked?: boolean;
  /** The "Browser help" switch (Step 9): when a call can't start here, show the help card instead of a one-line note. */
  helpOn?: boolean;
  /** The "Call helper" switch is on for this person (Admin > Chat launch). The server checks again. */
  relayOn?: boolean;
  /** call_permission() for this chat, checked when the page loaded (0075). */
  permission: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [phase, setPhase] = useState<Phase>("idle");
  const [note, setNote] = useState<string | null>(null);
  const [help, setHelp] = useState<CallBlock | null>(null);
  const { lang } = useChatT();
  // Where the person tapped Call: the note (for example "isn't in the call test yet") shows next to that button.
  const [from, setFrom] = useState<"top" | "bottom">("top");
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [route, setRoute] = useState<"direct" | "relay" | null>(null);
  // Step 11: the call screen can be made small (a bar at the top) to look at other chats or pages during the call.
  const [small, setSmall] = useState(false);
  const soundReady = useCallSoundReady();

  const phaseRef = useRef<Phase>("idle");
  const callRef = useRef<string | null>(null);
  const roleRef = useRef<"caller" | "callee" | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const offerRef = useRef<RTCSessionDescriptionInit | null>(null);
  const answeredRef = useRef(false);
  const lastSignal = useRef(0);
  const endedRef = useRef(true);
  const timers = useRef<number[]>([]);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const connectedAt = useRef(0);
  const passRef = useRef<RelayPass | null>(null);
  const passCode = useRef<string | null>(null);
  // 25 Dec 2026 fixes:
  // - "End" while the browser is still asking for the microphone used to do nothing (no call existed yet), so the
  //   screen stayed on "Allow the microphone to call". cancelRef stops the call from going on once the question closes.
  const cancelRef = useRef(false);
  // - The answering phone asks for its helper pass while it rings, so the pass is ready when the person taps Answer.
  const passingRef = useRef<Promise<void> | null>(null);
  // - Did the two phones get as far as trying to reach each other? Then a failure means "no route between the phones".
  const triedRef = useRef(false);

  const go = useCallback((p: Phase) => { phaseRef.current = p; setPhase(p); }, []);
  const later = useCallback((fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); }, []);
  const every = useCallback((fn: () => void, ms: number) => { timers.current.push(window.setInterval(fn, ms)); }, []);

  /** Stop everything: the microphone (every track), the connection, the sound, the checks. */
  const release = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (pcRef.current) { pcRef.current.ontrack = null; pcRef.current.onconnectionstatechange = null; pcRef.current.close(); }
    pcRef.current = null;
    if (audioRef.current) { audioRef.current.pause(); audioRef.current.srcObject = null; }
    timers.current.forEach((t) => { window.clearTimeout(t); window.clearInterval(t); });
    timers.current = [];
    if (channelRef.current && supabase) void supabase.removeChannel(channelRef.current);
    channelRef.current = null;
    offerRef.current = null;
    answeredRef.current = false;
    const used = passRef.current;
    if (used?.username && callRef.current) revokePass(callRef.current, used.username);
    passRef.current = null;
  }, [supabase]);

  /** End the call on this screen; tell the database unless it already knows (the other person ended it). */
  const finish = useCallback((end: EndNote, reason: "missed" | "failed" | null, tellDb: boolean) => {
    if (endedRef.current) return;
    endedRef.current = true;
    const id = callRef.current;
    // The caller gave up (or nobody answered) before the other person picked up: their phone gets "Missed call".
    const unanswered = roleRef.current === "caller" && (phaseRef.current === "calling" || phaseRef.current === "ringing");
    // The phones swapped notes and tried every way but found none, and no helper pass was used: say so plainly.
    const noRoute = end === "failed" && triedRef.current && !passRef.current && !passCode.current?.startsWith("cap_");
    if (end === "failed") console.warn("[FLAME PH call] couldn't connect", { tried: triedRef.current, helper: Boolean(passRef.current), helperCode: passCode.current, phase: phaseRef.current });
    // (A database request only runs when awaited or then-ed, so it is sent with .then().)
    if (tellDb && id && supabase) {
      supabase.rpc("end_call", { p_call: id, p_reason: reason }).then(() => { callsChanged(); if (unanswered) alertOther(id, "missed"); }, () => {});
    } else window.setTimeout(callsChanged, 800);
    release();
    setMuted(false); setSpeaker(false); setHint(null); setRoute(null);
    setNote(endText(end === "failed" && passCode.current === "cap_reached" ? "helper_paused" : end === "failed" && passCode.current === "cap_unknown" ? "helper_safe" : noRoute ? "no_route" : end));
    triedRef.current = false; passingRef.current = null;
    go("ended");
    const was = id;
    window.setTimeout(() => { if (phaseRef.current === "ended" && callRef.current === was) { go("idle"); callRef.current = null; roleRef.current = null; } }, 4000);
  }, [go, release, supabase]);

  /** The other person ended it, or the database closed it. */
  const onRow = useCallback((row: CallRow) => {
    if (row.id !== callRef.current || endedRef.current) return;
    if (row.status === "ended") {
      const caller = roleRef.current === "caller";
      const map: Record<string, EndNote> = caller
        ? { declined: "declined", missed: "no_answer", busy: "busy", failed: "failed", completed: "hung_up", cancelled: "cancelled" }
        : { cancelled: "missed", missed: "missed", failed: "failed", completed: "hung_up", declined: "you_declined" };
      finish(map[row.end_reason ?? ""] ?? "hung_up", null, false);
      return;
    }
    if (row.status === "connected" && roleRef.current === "caller" && (phaseRef.current === "calling" || phaseRef.current === "ringing")) {
      go("connecting");
      later(() => { if (phaseRef.current === "connecting") finish("failed", "failed", true); }, CONNECT_SECONDS * 1000);
    }
  }, [finish, go, later]);

  const onSignal = useCallback(async (s: Signal) => {
    if (s.id <= lastSignal.current) return;
    lastSignal.current = s.id;
    if (s.sender_id === me || endedRef.current) return;
    if (roleRef.current === "caller") {
      if (s.kind === "ringing" && phaseRef.current === "calling") go("ringing");
      if (s.kind === "answer" && s.payload?.sdp && pcRef.current && !answeredRef.current) {
        answeredRef.current = true;
        try { await pcRef.current.setRemoteDescription({ type: "answer", sdp: s.payload.sdp }); }
        catch { finish("failed", "failed", true); }
      }
    } else if (s.kind === "offer" && s.payload?.sdp) {
      offerRef.current = { type: "offer", sdp: s.payload.sdp };
    }
  }, [finish, go, me]);

  /** Read what is new for this call: the call itself and the other phone's notes. */
  const pull = useCallback(async () => {
    const id = callRef.current;
    if (!supabase || !id || endedRef.current) return;
    const [{ data: row }, { data: sigs }] = await Promise.all([
      supabase.from("calls").select("id, caller_id, callee_id, status, end_reason, started_at").eq("id", id).maybeSingle(),
      supabase.from("call_signals").select("id, sender_id, kind, payload").eq("call_id", id).gt("id", lastSignal.current).order("id").limit(50),
    ]);
    for (const s of (sigs ?? []) as Signal[]) await onSignal(s);
    if (row) onRow(row as CallRow);
  }, [onRow, onSignal, supabase]);

  /** Follow one call: live updates, and a check every second as a safety net. */
  const follow = useCallback(async (id: string) => {
    if (!supabase) return;
    lastSignal.current = 0;
    const { data } = await supabase.auth.getSession();
    if (data.session) supabase.realtime.setAuth(data.session.access_token);
    channelRef.current = supabase.channel(`call-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "call_signals", filter: `call_id=eq.${id}` }, (p) => { void onSignal(p.new as Signal); })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "calls", filter: `id=eq.${id}` }, (p) => { onRow(p.new as CallRow); })
      .subscribe();
    every(() => { void pull(); }, 1000);
    void pull();
  }, [every, onRow, onSignal, pull, supabase]);

  /** A new connection with my microphone in it; the other person's voice plays in the hidden player. */
  const connection = useCallback((stream: MediaStream) => {
    const pass = passRef.current;
    // Phone to phone first: with a helper pass the phones still try the direct ways, and only use the helper if those
    // fail. (An admin's test call can be forced through the helper.)
    const pc = new RTCPeerConnection({
      iceServers: [...DIRECT_ICE_SERVERS, ...(pass?.iceServers ?? [])],
      iceTransportPolicy: pass?.forceRelay ? "relay" : "all",
    });
    stream.getAudioTracks().forEach((t) => pc.addTrack(t, stream));
    pc.ontrack = (e) => {
      const a = audioRef.current;
      if (a) { a.srcObject = e.streams[0] ?? new MediaStream([e.track]); void a.play().catch(() => {}); }
    };
    let lost = 0;
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === "connected") {
        window.clearTimeout(lost);
        if (phaseRef.current !== "connected") {
          connectedAt.current = Date.now(); setSeconds(0); go("connected");
          every(() => setSeconds((Date.now() - connectedAt.current) / 1000), 1000);
          // Which way won? Checked twice (the phones can still switch to a better way in the first seconds).
          const check = async () => {
            if (pcRef.current !== pc || endedRef.current) return;
            const helper = wentThroughHelper(await pc.getStats().catch(() => []));
            if (helper === null) return;
            setRoute(helper ? "relay" : "direct");
            const id = callRef.current;
            if (helper && id && supabase) supabase.rpc("set_call_route", { p_call: id, p_route: "relay" }).then(() => {}, () => {});
          };
          later(() => { void check(); }, 1500);
          later(() => { void check(); }, 6000);
        }
      } else if (st === "failed") {
        finish(phaseRef.current === "connected" ? "lost" : "failed", "failed", true);
      } else if (st === "disconnected") {
        window.clearTimeout(lost);
        lost = window.setTimeout(() => { if (pc.connectionState !== "connected") finish("lost", "failed", true); }, LOST_SECONDS * 1000);
        timers.current.push(lost);
      }
    };
    pcRef.current = pc;
    triedRef.current = true;
    return pc;
  }, [every, finish, go, later, supabase]);

  /** Get the helper pass (only when the switch is on for this person). */
  const getPass = async (id: string) => {
    passRef.current = null; passCode.current = null;
    if (!relayOn) return;
    const { pass, code } = await relayPass(id);
    if (endedRef.current || callRef.current !== id) { if (pass?.username) revokePass(id, pass.username); return; }
    passRef.current = pass; passCode.current = code;
  };

  const getPassRef = useRef(getPass);
  getPassRef.current = getPass;

  const supported = () => typeof window !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof RTCPeerConnection !== "undefined";

  /** Caller: tap the phone icon. */
  const call = async () => {
    if (!supabase || phaseRef.current !== "idle") return;
    setNote(null);
    setHelp(null);
    cancelRef.current = false;
    // Tapped End before the call really started: stop here, quietly.
    const stopped = () => { if (!cancelRef.current) return false; go("idle"); return true; };
    go("checking");
    // Step 9: check what this browser can really do first (this never asks for the microphone).
    const able = helpOn ? await readAbilities() : null;
    if (stopped()) return;
    if (able && !able.online) { setHelp("no_connection"); go("idle"); return; }
    const { data: answer, error: permError } = await supabase.rpc("call_permission", { p_conversation: conversationId, p_kind: "voice" });
    if (helpOn && permError && isNetworkError(permError.message)) { setHelp("no_connection"); go("idle"); return; }
    if (stopped()) return;
    const denied = callDeniedText(answer);
    if (denied) { setNote(denied); go("idle"); return; }
    const before = able ? blockBefore(able) : null;
    if (before) { setHelp(before); go("idle"); return; }
    if (!supported()) { setNote(CALL_END_TEXT.no_support); go("idle"); return; }
    go("mic");
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia(CALL_MEDIA); }
    catch (e) {
      if (stopped()) return;
      const after = helpOn ? blockAfterMic(e, isInAppBrowser(navigator.userAgent)) : null;
      if (after) setHelp(after); else setNote(CALL_END_TEXT[micErrorEnd(e)]);
      go("idle"); return;
    }
    // The microphone was allowed after the person tapped End: switch it straight off again, no call.
    if (cancelRef.current) { stream.getTracks().forEach((t) => t.stop()); go("idle"); return; }
    streamRef.current = stream;
    const { data: id, error } = await supabase.rpc("start_call", { p_conversation: conversationId });
    if (error || typeof id !== "string") {
      release();
      if (helpOn && isNetworkError(error?.message)) setHelp("no_connection"); else setNote(callErrorText(error?.message));
      go("idle"); return;
    }
    callRef.current = id; roleRef.current = "caller"; endedRef.current = false;
    const { data: row } = await supabase.from("calls").select("status, end_reason").eq("id", id).maybeSingle();
    if (row?.status === "ended") { finish(row.end_reason === "busy" ? "busy" : "failed", null, false); if (row.end_reason === "busy") alertOther(id, "missed"); return; }
    go("calling");
    alertOther(id, "ring");
    callsChanged();
    await getPass(id);
    if (endedRef.current) return;
    try {
      const pc = connection(stream);
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc, passRef.current ? GATHER_WITH_HELPER_MS : GATHER_MS);
      if (endedRef.current) return;
      const { error: e2 } = await supabase.rpc("send_call_signal", { p_call: id, p_kind: "offer", p_payload: { type: "offer", sdp: pc.localDescription?.sdp } });
      if (e2) { finish("failed", "failed", true); return; }
    } catch { finish("failed", "failed", true); return; }
    await follow(id);
    later(() => { if (phaseRef.current === "calling" || phaseRef.current === "ringing") finish("no_answer", "missed", true); }, RING_SECONDS * 1000);
  };

  /** The other person: an incoming call for this chat. */
  const ring = useCallback(async (row: CallRow) => {
    if (!supabase || phaseRef.current !== "idle" || row.callee_id !== me || row.status !== "ringing") return;
    if (Date.now() - new Date(row.started_at).getTime() > RING_SECONDS * 1000) return;
    callRef.current = row.id; roleRef.current = "callee"; endedRef.current = false;
    setNote(null);
    go("incoming");
    supabase.rpc("send_call_signal", { p_call: row.id, p_kind: "ringing", p_payload: null }).then(() => {}, () => {});
    // Ask for the helper pass now, while it rings, so Answer doesn't have to wait for it.
    passingRef.current = getPassRef.current(row.id);
    await follow(row.id);
  }, [follow, go, me, supabase]);

  const answer = async () => {
    const id = callRef.current;
    if (!supabase || !id || phaseRef.current !== "incoming") return;
    if (!supported()) { finish("no_support", "failed", true); if (helpOn) setHelp("cant_call"); return; }
    go("mic");
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia(CALL_MEDIA); }
    catch (e) {
      finish(micErrorEnd(e), "failed", true);
      const after = helpOn ? blockAfterMic(e, isInAppBrowser(navigator.userAgent)) : null;
      if (after) setHelp(after);
      return;
    }
    if (endedRef.current) { stream.getTracks().forEach((t) => t.stop()); return; }
    streamRef.current = stream;
    const { data: ok, error } = await supabase.rpc("answer_call", { p_call: id });
    if (error || ok !== "ok") {
      if (ok === "ended") { finish("too_late", null, false); return; }
      endedRef.current = false; finish("failed", null, false);
      setNote(error ? callErrorText(error.message) : callDeniedText(ok) ?? CALL_END_TEXT.failed);
      return;
    }
    go("connecting");
    later(() => { if (phaseRef.current === "connecting") finish("failed", "failed", true); }, CONNECT_SECONDS * 1000);
    // The pass asked for while it rang (or a new one if that didn't happen).
    const passing = passingRef.current ?? getPass(id);
    // The offer is usually here already. If the person answered very fast, the caller's phone may still be getting it
    // ready: wait up to OFFER_WAIT_SECONDS for it (it was 5 s, and fast answers failed).
    for (let i = 0; i < OFFER_WAIT_SECONDS * 2 && !offerRef.current && !endedRef.current; i++) { await pull(); if (!offerRef.current) await new Promise((r) => setTimeout(r, 500)); }
    if (!offerRef.current || endedRef.current) { finish("failed", "failed", true); return; }
    await passing;
    if (endedRef.current) return;
    try {
      const pc = connection(stream);
      await pc.setRemoteDescription(offerRef.current);
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc, passRef.current ? GATHER_WITH_HELPER_MS : GATHER_MS);
      if (endedRef.current) return;
      const { error: e2 } = await supabase.rpc("send_call_signal", { p_call: id, p_kind: "answer", p_payload: { type: "answer", sdp: pc.localDescription?.sdp } });
      if (e2) finish("failed", "failed", true);
    } catch { finish("failed", "failed", true); }
  };

  const hangUp = () => {
    const p = phaseRef.current;
    // No call exists yet (still checking, or the browser is still asking for the microphone): just stop.
    if (endedRef.current && (p === "checking" || p === "mic")) { cancelRef.current = true; setHint(null); go("idle"); return; }
    if (roleRef.current === "callee" && p === "incoming") finish("you_declined", null, true);
    else finish(p === "calling" || p === "ringing" ? "cancelled" : "hung_up", null, true);
  };

  const toggleMute = () => {
    const next = !muted;
    streamRef.current?.getAudioTracks().forEach((t) => { t.enabled = !next; });
    setMuted(next);
  };

  /** Loudspeaker: only where the browser lets a page choose where sound plays. Elsewhere the phone decides. */
  const toggleSpeaker = async () => {
    const a = audioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!a?.setSinkId || !navigator.mediaDevices?.enumerateDevices) { setHint("Your phone decides where the sound plays. Use the volume buttons."); return; }
    try {
      const outs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audiooutput");
      const loud = outs.find((d) => /speaker/i.test(d.label) && d.deviceId !== "default");
      if (!loud) { setHint("Your phone decides where the sound plays. Use the volume buttons."); return; }
      await a.setSinkId(speaker ? "default" : loud.deviceId);
      setSpeaker(!speaker); setHint(null);
    } catch { setHint("Your phone decides where the sound plays. Use the volume buttons."); }
  };

  // The Call button next to Send starts the same call as the phone icon at the top.
  const callRef2 = useRef(call);
  callRef2.current = call;
  useEffect(() => {
    const onStart = (e: Event) => {
      if ((e as CustomEvent<StartCallDetail>).detail?.conversationId !== conversationId) return;
      setFrom("bottom");
      void callRef2.current();
    };
    window.addEventListener(START_CALL_EVENT, onStart);
    return () => window.removeEventListener(START_CALL_EVENT, onStart);
  }, [conversationId]);

  // Incoming calls for this chat: live, and a check every 3 seconds as a safety net (only while nothing is happening).
  const canCall = permission === "ok";
  useEffect(() => {
    if (!supabase || !canCall) return;
    let ch: RealtimeChannel | null = null;
    let stop = false;
    const look = async () => {
      if (phaseRef.current !== "idle" || document.visibilityState !== "visible") return;
      const since = new Date(Date.now() - RING_SECONDS * 1000).toISOString();
      const { data } = await supabase.from("calls").select("id, caller_id, callee_id, status, end_reason, started_at")
        .eq("conversation_id", conversationId).eq("callee_id", me).eq("status", "ringing").gt("started_at", since)
        .order("started_at", { ascending: false }).limit(1);
      if (!stop && data?.[0]) void ring(data[0] as CallRow);
    };
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (stop) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      ch = supabase.channel(`calls-in-${conversationId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "calls", filter: `callee_id=eq.${me}` }, (p) => {
          const row = p.new as CallRow & { conversation_id?: string };
          if (row.conversation_id === conversationId) void ring(row);
        })
        .subscribe();
    })();
    void look();
    const t = window.setInterval(() => { void look(); }, 3000);
    return () => { stop = true; window.clearInterval(t); if (ch) void supabase.removeChannel(ch); };
  }, [supabase, canCall, conversationId, me, ring]);

  // Leaving the page (or closing it) ends the call and stops the microphone.
  useEffect(() => {
    const leave = () => { if (!endedRef.current) finish("hung_up", null, true); };
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); leave(); };
  }, [finish]);

  // Step 6: "Answer" on the incoming call card (any FLAME PH page) opens this chat with ?answer=<call>; the call is
  // answered here at once. If the phone doesn't allow that, the call screen stays up with its own Answer button.
  const answerRef = useRef(answer);
  answerRef.current = answer;
  useEffect(() => {
    if (!supabase || !canCall) return;
    const want = new URLSearchParams(window.location.search).get("answer");
    if (!want || !/^[0-9a-f-]{36}$/i.test(want)) return;
    const u = new URL(window.location.href);
    u.searchParams.delete("answer");
    window.history.replaceState(window.history.state, "", u.toString());
    void (async () => {
      const { data } = await supabase.from("calls").select("id, caller_id, callee_id, status, end_reason, started_at")
        .eq("id", want).eq("conversation_id", conversationId).maybeSingle();
      if (!data) return;
      await ring(data as CallRow);
      if (phaseRef.current === "incoming" && callRef.current === want) void answerRef.current();
    })();
  }, [supabase, canCall, conversationId, ring]);

  // Ring sound, buzz and background alert (24 Dec 2026). The person being called hears a ring and the phone buzzes
  // (where the phone allows it); the caller hears the usual "ringing" tone once the other phone shows the call.
  useEffect(() => unlockCallSound(), []);
  // The note from a tapped bottom button floats at the top of the screen (so it never covers the Call or Send
  // buttons) and goes away by itself after 8 seconds.
  useEffect(() => {
    if (!note || from !== "bottom" || phase !== "idle") return;
    const t = window.setTimeout(() => setNote(null), 8000);
    return () => window.clearTimeout(t);
  }, [note, from, phase]);
  useEffect(() => {
    if (phase === "ringing") return startRing("ringback");
    if (phase !== "incoming") return;
    const stop = startRing("incoming");
    const close = showCallAlert(callRef.current ?? "", `/messages/${conversationId}`);
    const title = document.title;
    const flip = window.setInterval(() => { document.title = document.title === title ? `📞 Incoming call · ${otherName}` : title; }, 1000);
    return () => { stop(); close(); window.clearInterval(flip); document.title = title; };
  }, [phase, otherName, conversationId]);

  // Still on "Allow the microphone" after a few seconds: the browser's question may be small or hidden. Say where it is.
  useEffect(() => {
    if (phase !== "mic") return;
    const t = window.setTimeout(() => setHint(MIC_WAIT_HINT), MIC_HINT_SECONDS * 1000);
    return () => { window.clearTimeout(t); setHint((h) => (h === MIC_WAIT_HINT ? null : h)); };
  }, [phase]);

  const open = phase !== "idle" && phase !== "checking";
  // Step 11: tell the site frame a call is going on, so the box stays while pages change (and links to the other
  // address open a new tab). The call is "going on" from asking for the microphone until it ends.
  const live = open && phase !== "ended";
  useEffect(() => { setActiveCall(conversationId, live); if (!live) setSmall(false); }, [conversationId, live]);
  useEffect(() => () => setActiveCall(conversationId, false), [conversationId]);
  const canShrink = live && phase !== "incoming" && phase !== "mic";
  const status = phase === "connected" ? callClock(seconds) : phase === "ended" ? note ?? CALL_END_TEXT.hung_up : CALL_PHASE_TEXT[phase === "idle" ? "checking" : phase];
  const round = "inline-flex flex-col items-center justify-center gap-1 rounded-full font-semibold";

  return (
    <>
      {!docked && (
        <button type="button" onClick={() => { setFrom("top"); void call(); }} disabled={phase !== "idle"}
          aria-label={`Voice call ${otherName}`} title="Voice call"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-primary hover:border-primary disabled:opacity-50">
          <PhoneIcon />
        </button>
      )}
      {note && phase === "idle" && from === "top" && !docked && (
        <p role="status" className="basis-full text-sm text-muted">{note}</p>
      )}
      {note && phase === "idle" && (from === "bottom" || docked) && (
        <p role="status" data-call-note="bottom"
          className="card fixed inset-x-3 top-20 z-40 mx-auto flex max-w-xl items-center gap-2 p-3 text-sm font-semibold shadow-lg">
          <span className="min-w-0 flex-1">{note}</span>
          <button type="button" onClick={() => setNote(null)} aria-label="Close" className="grid min-h-11 min-w-11 place-items-center">✕</button>
        </p>
      )}
      {help && phase !== "incoming" && typeof document !== "undefined" && createPortal(
        <CallHelpCard block={help} conversationId={conversationId} lang={helpLang(lang)}
          onClose={() => setHelp(null)} onRetry={() => { setFrom("top"); void call(); }} />, document.body)}
      <audio ref={audioRef} autoPlay playsInline hidden />
      {/* The call screen sits directly on the page body, above the site bars, so nothing can cover End or Mute. */}
      {open && small && canShrink && typeof document !== "undefined" && createPortal(
        <div role="status" data-call-bar data-call-phase={phase}
          className="fixed inset-x-0 top-0 z-[60] flex items-center gap-2 bg-[#14213d] px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-white shadow-lg">
          <button type="button" onClick={() => setSmall(false)} data-call-restore className="flex min-h-12 min-w-0 flex-1 items-center gap-2 text-left">
            <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ok"><PhoneIcon size={18} /></span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{otherName}</span>
              <span className="block text-xs tabular-nums text-white/80" data-call-status>{status} · tap to open</span>
            </span>
          </button>
          <button type="button" onClick={toggleMute} aria-pressed={muted} aria-label={muted ? "Unmute" : "Mute"}
            className={`grid h-12 w-12 shrink-0 place-items-center rounded-full ${muted ? "bg-white text-[#14213d]" : "bg-white/15"}`}>
            <span aria-hidden>{muted ? "🔇" : "🎙️"}</span>
          </button>
          <button type="button" onClick={hangUp} aria-label="End call" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-danger">
            <span className="rotate-[135deg]"><PhoneIcon size={20} /></span>
          </button>
        </div>,
        document.body,
      )}
      {open && !(small && canShrink) && typeof document !== "undefined" && createPortal(
        <div role="dialog" aria-modal="true" aria-labelledby="call-name" data-call-phase={phase}
          className="fixed inset-0 z-[60] flex flex-col items-center justify-between bg-[#14213d] px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(3rem,env(safe-area-inset-top))] text-white">
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-white/10 text-4xl font-bold" aria-hidden>
              {otherName.trim().charAt(0).toUpperCase() || "?"}
            </div>
            <h2 id="call-name" className="max-w-[18rem] truncate text-2xl font-bold">{otherName}</h2>
            <p aria-live="polite" className="min-h-6 text-lg tabular-nums text-white/85" data-call-status>{status}</p>
            <p className="text-sm text-white/70" data-call-route={route ?? undefined}>
              Voice call · the camera is never used{phase === "connected" && route === "relay" ? " · through the FLAME PH call helper" : ""}
            </p>
            {canShrink && (
              <button type="button" onClick={() => setSmall(true)} data-call-minimize
                className="min-h-11 rounded-full bg-white/15 px-4 text-sm font-semibold">Make small · keep talking while you look around</button>
            )}
            {phase === "incoming" && !soundReady && <p className="text-sm text-white/80" data-tap-for-sound>{TAP_FOR_SOUND}</p>}
            {phase === "calling" && (
              <p className="max-w-[20rem] text-sm text-white/80" data-call-hint>Their phone rings only while FLAME PH is open on it. If nothing happens, send a message: &quot;Open our chat, I&apos;m calling.&quot;</p>
            )}
          </div>

          {hint && <p role="status" className="max-w-xs text-center text-sm text-white/85">{hint}</p>}

          {phase === "incoming" ? (
            <div className="flex w-full max-w-xs justify-between">
              <button type="button" onClick={hangUp} className={`${round} h-20 w-20 bg-danger text-white`} aria-label={`Decline call from ${otherName}`}>
                <span className="rotate-[135deg]"><PhoneIcon size={28} /></span><span className="text-xs">Decline</span>
              </button>
              <button type="button" onClick={() => void answer()} className={`${round} h-20 w-20 bg-ok text-white`} aria-label={`Answer call from ${otherName}`}>
                <PhoneIcon size={28} /><span className="text-xs">Answer</span>
              </button>
            </div>
          ) : phase === "ended" ? (
            <button type="button" onClick={() => { go("idle"); callRef.current = null; roleRef.current = null; }}
              className="min-h-12 w-full max-w-xs rounded-full bg-white/15 px-4 font-semibold">Back to chat</button>
          ) : (
            <div className="flex w-full max-w-xs items-end justify-between">
              <button type="button" onClick={toggleMute} aria-pressed={muted} disabled={!streamRef.current && phase === "mic"}
                className={`${round} h-16 w-16 ${muted ? "bg-white text-[#14213d]" : "bg-white/15"}`}>
                <span aria-hidden className="text-xl">{muted ? "🔇" : "🎙️"}</span><span className="text-xs">{muted ? "Muted" : "Mute"}</span>
              </button>
              <button type="button" onClick={hangUp} className={`${round} h-20 w-20 bg-danger text-white`} aria-label="End call">
                <span className="rotate-[135deg]"><PhoneIcon size={28} /></span><span className="text-xs">End</span>
              </button>
              <button type="button" onClick={() => void toggleSpeaker()} aria-pressed={speaker}
                className={`${round} h-16 w-16 ${speaker ? "bg-white text-[#14213d]" : "bg-white/15"}`}>
                <span aria-hidden className="text-xl">🔊</span><span className="text-xs">Speaker</span>
              </button>
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}

/**
 * The second Call button, next to Send (owner's ask, 24 Dec 2026): big, with a word on it, easy to find with a thumb.
 * It shows only where the phone icon shows (same rules), and starts the same call through the one call box.
 */
export function CallNearSend({ conversationId, otherName, label }: { conversationId: string; otherName: string; label: string }) {
  return (
    <button type="button" data-call-near-send
      onClick={() => window.dispatchEvent(new CustomEvent<StartCallDetail>(START_CALL_EVENT, { detail: { conversationId } }))}
      aria-label={`Voice call ${otherName}`}
      className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full border-2 border-primary px-4 font-bold text-primary hover:bg-primary-soft">
      <PhoneIcon size={20} />{label}
    </button>
  );
}
