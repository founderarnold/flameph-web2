"use client";
// The call screens, redrawn like the top messengers (owner, 25 Dec 2026: "check Messenger, WhatsApp, Telegram, Viber,
// WeChat, KakaoTalk … including the UI/UX for calling"). LOOK ONLY: this file draws what VoiceCall.tsx tells it. The
// call itself (microphone, the two phones finding each other, the database steps) stays in VoiceCall.tsx.
// - Full screen: the person's photo with soft moving rings while it rings, their name, clear words (Calling,
//   Ringing, Connecting), the timer, and big round buttons with words under them.
// - Incoming: Decline and Answer, plus "Message instead": ready lines like "Can't talk now. I'll call you back." that
//   decline the call and send the line in the chat (WhatsApp, Telegram, iPhone).
// - Made small: a green bar at the top, "Tap to go back to the call", with the timer, Mute and End (WhatsApp, Messenger).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CALL_QUICK_LINES } from "@/lib/chat-rich";
import { reminderNote, type ReminderState } from "@/lib/call-reminder";
import { CALL_PRIVACY_LABEL } from "@/lib/calls";

export type CallScreenPhase = "mic" | "calling" | "ringing" | "incoming" | "connecting" | "connected" | "reconnecting" | "ended" | string;

export function CallPhoneIcon({ size = 22, down = false }: { size?: number; down?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden
      className={down ? "rotate-[135deg]" : undefined}>
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
    </svg>
  );
}
function MicIcon({ off }: { off: boolean }) {
  return (
    <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <rect x="9" y="2.5" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  );
}
function SpeakerIcon() {
  return (
    <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </svg>
  );
}
function CameraIcon({ off }: { off: boolean }) {
  return (
    <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2.5" y="6" width="13" height="12" rx="2.5" /><path d="M15.5 10.5l6-3.5v10l-6-3.5z" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  );
}
function ChatIcon() {
  return (
    <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4A8 8 0 1 1 20 12z" />
    </svg>
  );
}

/** The big round picture: their photo or first letter, with rings that move out while it rings. */
function CallFace({ name, photo, rings }: { name: string; photo?: string | null; rings: boolean }) {
  return (
    <div className="relative grid size-40 place-items-center" aria-hidden data-call-face>
      {rings && <><span className="call-ring" /><span className="call-ring call-ring-2" /><span className="call-ring call-ring-3" /></>}
      <span className="relative grid size-28 place-items-center overflow-hidden rounded-full bg-white/15 text-5xl font-bold ring-4 ring-white/20">
        {/* eslint-disable-next-line @next/next/no-img-element -- member photo, already a small public picture */}
        {photo ? <img src={photo} alt="" className="size-full object-cover" /> : (name.trim().charAt(0).toUpperCase() || "?")}
      </span>
    </div>
  );
}

/** A round button with its word under it (WhatsApp, Viber). */
function RoundButton({ label, onClick, tone = "glass", pressed, disabled, big, children, ariaLabel, data }: {
  label: string; onClick: () => void; tone?: "glass" | "red" | "green" | "on"; pressed?: boolean; disabled?: boolean; big?: boolean;
  children: React.ReactNode; ariaLabel?: string; data?: Record<string, string>;
}) {
  const color = tone === "red" ? "bg-danger text-white" : tone === "green" ? "bg-ok text-white call-answer-pulse" : tone === "on" ? "bg-white text-[#14213d]" : "bg-white/15 text-white hover:bg-white/25";
  return (
    <span className="flex flex-col items-center gap-1.5">
      <button type="button" onClick={onClick} aria-pressed={pressed} disabled={disabled} aria-label={ariaLabel ?? label} {...data}
        className={`grid place-items-center rounded-full shadow-lg transition-transform active:scale-95 disabled:opacity-40 ${big ? "size-20" : "size-16"} ${color}`}>
        {children}
      </button>
      <span aria-hidden className="text-xs font-semibold text-white/90">{label}</span>
    </span>
  );
}

export type CallScreenProps = {
  phase: CallScreenPhase;
  otherName: string;
  photo?: string | null;
  /** The words under the name: "Calling…", "Ringing…", "4:05", "Call ended". */
  status: string;
  /** One more line under the status (for example the call helper note), or null. */
  detail?: string | null;
  /** How the call is going through ("direct" or "relay"), kept as a tag for the tests. */
  route?: string | null;
  hint?: string | null;
  /** Shown while ringing on this phone before the first tap (the browser blocks sound until then). */
  tapForSound?: string | null;
  /** Shown while calling: a tip for when nothing happens. */
  callingTip?: string | null;
  muted: boolean;
  speaker: boolean;
  micReady: boolean;
  small: boolean;
  canShrink: boolean;
  onMute: () => void;
  onSpeaker: () => void;
  onEnd: () => void;
  onAnswer: () => void;
  onDecline: () => void;
  onShrink: () => void;
  onRestore: () => void;
  onDone: () => void;
  /** "Open our chat, I'm calling" (call-reminder.ts): null = not offered on this screen. */
  reminder?: ReminderState | null;
  /** Send the "open our chat" message now (while calling, or again on the end screen). */
  onRemind?: () => void;
  /** End screen after a call that didn't go through: call again. */
  onCallAgain?: () => void;
  /** "Message instead": decline and send this line in the chat. Leave out to hide the choice. */
  onMessageInstead?: (line: string) => void;
  /** Step 15: a video call (null or left out = voice). The camera always starts off. */
  video?: {
    remoteRef: React.RefObject<HTMLVideoElement | null>; localRef: React.RefObject<HTMLVideoElement | null>;
    cameraOn: boolean; theirVideo: boolean; onCamera: () => void;
    /** "25:00 left" on the caller's screen, or null. */
    timeLeft: string | null; warn: boolean;
  } | null;
};

/** Draws the call screen (or the small green bar) on the page body, above everything, so nothing covers End. */
export function CallScreen(p: CallScreenProps) {
  // Drawn only once the page is on the phone (the server has no page body to put it on).
  const [here, setHere] = useState(false);
  useEffect(() => setHere(true), []);
  if (!here) return null;
  return createPortal(p.small && p.canShrink ? <CallBar {...p} /> : <CallFull {...p} />, document.body);
}

function CallBar(p: CallScreenProps) {
  return (
    <div role="status" data-call-bar data-call-phase={p.phase}
      className="fixed inset-x-0 top-0 z-[60] flex items-center gap-2 bg-ok px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-white shadow-lg">
      <button type="button" onClick={p.onRestore} data-call-restore className="flex min-h-12 min-w-0 flex-1 items-center gap-2 text-left">
        <span aria-hidden className="relative grid size-9 shrink-0 place-items-center rounded-full bg-white/20">
          <span className="absolute inset-0 animate-ping rounded-full bg-white/20 motion-reduce:hidden" /><CallPhoneIcon size={18} />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{p.otherName} · <span className="tabular-nums" data-call-status>{p.status}</span></span>
          <span className="block text-xs text-white/90">Tap to go back to the call</span>
        </span>
      </button>
      <button type="button" onClick={p.onMute} aria-pressed={p.muted} aria-label={p.muted ? "Unmute" : "Mute"}
        className={`grid size-12 shrink-0 place-items-center rounded-full ${p.muted ? "bg-white text-ok" : "bg-white/20"}`}><MicIcon off={p.muted} /></button>
      <button type="button" onClick={p.onEnd} aria-label="End call" className="grid size-12 shrink-0 place-items-center rounded-full bg-danger">
        <CallPhoneIcon size={20} down />
      </button>
    </div>
  );
}

function CallFull(p: CallScreenProps) {
  const [quick, setQuick] = useState(false);
  const ringing = p.phase === "calling" || p.phase === "ringing" || p.phase === "incoming";
  const dots = p.phase === "calling" || p.phase === "ringing" || p.phase === "connecting";
  const connected = p.phase === "connected";
  const bg = p.phase === "ended" ? "from-[#1d2433] to-[#0e121b]" : connected ? "from-[#0f3d2e] via-[#14213d] to-[#0b1328]" : "from-[#c63d0c] via-[#7a2a3a] to-[#14213d]";
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="call-name" data-call-phase={p.phase}
      className={`fixed inset-0 z-[60] flex flex-col items-center justify-between overflow-y-auto bg-gradient-to-b ${bg} px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] text-white transition-colors duration-700`}>
      {p.video && <VideoLayer {...p} />}
      <div className="relative z-10 flex w-full max-w-md items-center justify-between">
        {p.canShrink ? (
          <button type="button" onClick={p.onShrink} data-call-minimize aria-label="Make small. Keep talking while you look around."
            className="inline-flex min-h-11 items-center gap-1 rounded-full bg-white/15 px-3 text-sm font-semibold">
            <span aria-hidden>⌄</span> Make small
          </button>
        ) : <span />}
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/80">
          <span aria-hidden>🔒</span> <span data-call-privacy>{p.video ? "FLAME PH video call" : "FLAME PH voice call"} · {CALL_PRIVACY_LABEL}</span>
        </span>
      </div>

      <div className={`relative z-10 flex flex-col items-center gap-2 text-center ${p.video?.theirVideo && connected ? "opacity-0" : ""}`}>
        <CallFace name={p.otherName} photo={p.photo} rings={ringing} />
        <h2 id="call-name" className="max-w-[18rem] truncate text-3xl font-bold">{p.otherName}</h2>
        <p aria-live="polite" className="min-h-7 text-lg tabular-nums text-white/90" data-call-status>
          {dots ? p.status.replace(/…$/, "") : p.status}{dots && <span aria-hidden className="call-dots" />}
        </p>
        {p.detail && <p className="max-w-[20rem] text-sm text-white/75" data-call-detail data-call-route={p.route ?? undefined}>{p.detail}</p>}
        {p.phase === "incoming" && p.tapForSound && <p className="text-sm text-white/85" data-tap-for-sound>{p.tapForSound}</p>}
        {p.phase === "calling" && p.callingTip && <p className="max-w-[20rem] text-sm text-white/80" data-call-hint>{p.callingTip}</p>}
        {p.phase === "calling" && p.onRemind && <RemindButton {...p} />}
        {p.phase === "ended" && p.reminder && <RemindBox {...p} />}
        {p.hint && <p role="status" className="max-w-xs rounded-xl bg-black/20 px-3 py-2 text-sm text-white/90">{p.hint}</p>}
      </div>

      {p.phase === "incoming" ? (
        <div className="relative z-10 flex w-full max-w-sm flex-col items-center gap-5">
          {p.onMessageInstead && (quick ? (
            <div role="group" aria-label="Message instead" data-call-quick className="w-full space-y-2 rounded-2xl bg-black/25 p-2">
              {CALL_QUICK_LINES.map((line) => (
                <button key={line} type="button" onClick={() => p.onMessageInstead?.(line)}
                  className="flex min-h-12 w-full items-center rounded-xl bg-white/10 px-3 text-left text-sm font-semibold hover:bg-white/20">{line}</button>
              ))}
              <button type="button" onClick={() => setQuick(false)} className="min-h-11 w-full text-sm font-semibold text-white/80 underline">Back</button>
            </div>
          ) : null)}
          <div className="flex w-full items-end justify-between px-2">
            <RoundButton label="Decline" tone="red" big onClick={p.onDecline} ariaLabel={`Decline call from ${p.otherName}`}><CallPhoneIcon size={30} down /></RoundButton>
            {p.onMessageInstead && !quick && (
              <RoundButton label="Message" onClick={() => setQuick(true)} ariaLabel="Decline and send a message instead" data={{ "data-call-message-instead": "" }}><ChatIcon /></RoundButton>
            )}
            <RoundButton label="Answer" tone="green" big onClick={p.onAnswer} ariaLabel={`Answer call from ${p.otherName}`}><CallPhoneIcon size={30} /></RoundButton>
          </div>
        </div>
      ) : p.phase === "ended" ? (
        <div className="relative z-10 flex w-full max-w-xs flex-col gap-3">
          {p.reminder && p.onCallAgain && (
            <button type="button" onClick={p.onCallAgain} data-call-again
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-ok px-4 font-bold text-white"><CallPhoneIcon size={20} /> Call again</button>
          )}
          <button type="button" onClick={p.onDone} className="min-h-12 w-full rounded-full bg-white px-4 font-bold text-[#14213d]">Back to chat</button>
        </div>
      ) : (
        <div className="relative z-10 w-full max-w-sm rounded-[2rem] bg-black/30 px-4 pb-4 pt-5 backdrop-blur-sm">
          {p.video?.timeLeft && connected && (
            <p role={p.video.warn ? "alert" : undefined} data-call-time-left data-warn={p.video.warn ? "" : undefined}
              className={`mb-3 text-center text-sm font-semibold tabular-nums ${p.video.warn ? "rounded-xl bg-amber-400 px-3 py-1.5 text-[#14213d]" : "text-white/85"}`}>
              {p.video.warn ? `Almost time: ${p.video.timeLeft}` : p.video.timeLeft}
            </p>
          )}
          <div className="flex items-end justify-between">
            <RoundButton label={p.muted ? "Muted" : "Mute"} tone={p.muted ? "on" : "glass"} pressed={p.muted} disabled={!p.micReady && p.phase === "mic"} onClick={p.onMute}>
              <MicIcon off={p.muted} />
            </RoundButton>
            {p.video && (
              <RoundButton label={p.video.cameraOn ? "Camera on" : "Camera"} tone={p.video.cameraOn ? "on" : "glass"} pressed={p.video.cameraOn}
                disabled={!connected} onClick={p.video.onCamera} ariaLabel={p.video.cameraOn ? "Turn camera off" : "Turn camera on"} data={{ "data-call-camera": p.video.cameraOn ? "on" : "off" }}>
                <CameraIcon off={!p.video.cameraOn} />
              </RoundButton>
            )}
            <RoundButton label="End" tone="red" big onClick={p.onEnd} ariaLabel="End call"><CallPhoneIcon size={30} down /></RoundButton>
            <RoundButton label="Speaker" tone={p.speaker ? "on" : "glass"} pressed={p.speaker} onClick={p.onSpeaker}><SpeakerIcon /></RoundButton>
          </div>
        </div>
      )}
    </div>
  );
}

/** While it still says "Calling…": one tap sends "Open our chat, I'm calling" as a chat message (with a link). */
function RemindButton(p: CallScreenProps) {
  const first = p.otherName.trim().split(/\s+/)[0] || p.otherName;
  if (p.reminder === "sent" || p.reminder === "sending") {
    return <p role="status" data-call-remind={p.reminder} className="max-w-[20rem] rounded-xl bg-black/25 px-3 py-2 text-sm font-semibold">
      {p.reminder === "sent" ? `✓ Sent. ${first} gets a message alert with a link to this chat.` : "Sending…"}</p>;
  }
  return (
    <button type="button" onClick={p.onRemind} data-call-remind={p.reminder ?? "ready"}
      className="inline-flex min-h-12 max-w-[20rem] items-center gap-2 rounded-full bg-white px-4 text-left text-sm font-bold text-[#14213d] shadow-lg">
      <span className="shrink-0"><ChatIcon /></span> {p.reminder === "failed" ? "Didn't send. Tap to try again" : `Tell ${first}: "Open our chat, I'm calling"`}
    </button>
  );
}

/** End screen after a call that didn't go through: what was sent, or a button to send it. */
function RemindBox(p: CallScreenProps) {
  const r = p.reminder as ReminderState;
  const tap = r === "ready" || r === "failed";
  return tap ? (
    <button type="button" onClick={p.onRemind} data-call-remind={r}
      className="inline-flex min-h-12 max-w-[20rem] items-center gap-2 rounded-2xl bg-white px-4 py-2 text-left text-sm font-bold text-[#14213d] shadow-lg">
      <span className="shrink-0"><ChatIcon /></span> {reminderNote(r, p.otherName)}
    </button>
  ) : (
    <p role="status" data-call-remind={r} className="max-w-[20rem] rounded-2xl bg-black/25 px-3 py-2 text-sm font-semibold">
      {r === "sent" ? "✓ " : ""}{reminderNote(r, p.otherName)}
    </p>
  );
}

/** Step 15: the video boxes. Their picture fills the screen while their camera is on; mine is a small mirror in the
 *  corner while my camera is on. Both start off. The sound plays from the call's hidden player, so these are muted. */
function VideoLayer(p: CallScreenProps) {
  const v = p.video;
  if (!v) return null;
  return (
    <>
      <video ref={v.remoteRef} autoPlay playsInline muted data-call-their-video={v.theirVideo ? "on" : "off"}
        className={`absolute inset-0 size-full bg-black object-cover ${v.theirVideo && p.phase === "connected" ? "" : "hidden"}`} />
      <video ref={v.localRef} autoPlay playsInline muted data-call-my-video={v.cameraOn ? "on" : "off"} aria-label="Your camera"
        className={`absolute right-3 top-[max(4rem,calc(env(safe-area-inset-top)+3.5rem))] z-20 aspect-[3/4] w-28 -scale-x-100 rounded-2xl border-2 border-white/70 bg-black object-cover shadow-lg sm:w-36 ${v.cameraOn ? "" : "hidden"}`} />
    </>
  );
}
