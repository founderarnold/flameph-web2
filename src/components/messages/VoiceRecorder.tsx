"use client";
// Voice notes (owner ask, 23 Dec 2026): easy for everyone.
// - Tap the mic once: it records; tap Send to send, the trash to delete, or Stop to listen first.
// - Or press and hold the mic: it records while you hold, sends when you let go, and cancels if you slide away.
//   (Only once the microphone is allowed, so the browser's question never pops up in the middle of a hold.)
// - The first time, a short note says what happens next ("your phone will ask: tap Allow") before the browser asks.
// - If the microphone is blocked, missing or busy, a panel shows plain steps for this phone and browser, with Try again,
//   instead of a one-line error. Buttons are 48px; it fits a 360px phone.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clock, voiceType, VOICE_MAX_SECONDS } from "@/lib/chat-media";
import { useChatT } from "@/components/messages/ChatLanguage";
import {
  canHold, HOLD_MIN_SECONDS, micDevice, micProblem, needsExplainer, SLIDE_CANCEL_PX, unblockSteps, voiceT,
  type MicProblem, type MicState,
} from "@/lib/voice-help";

const SAID_YES = "flame-mic-ok"; // this device allowed the mic before (browsers that can't tell us the permission state)
const HOLD_MS = 350;

type Sheet = { kind: "ask" } | { kind: "problem"; problem: MicProblem } | null;
type Mode = "idle" | "tap" | "hold" | "review";

async function readMicState(): Promise<MicState> {
  try {
    const p = await navigator.permissions?.query({ name: "microphone" as PermissionName });
    if (p && (p.state === "granted" || p.state === "prompt" || p.state === "denied")) return p.state;
  } catch { /* Firefox and older Safari can't tell */ }
  return "unknown";
}
const saidYesBefore = () => { try { return localStorage.getItem(SAID_YES) === "1"; } catch { return false; } };

export function VoiceRecorder({ onDone, onRecording, disabled }: {
  onDone: (blob: Blob, seconds: number) => void;
  /** Kept for the screens that pass it; problems now show in the recorder's own help panel. */
  onError?: (code: string) => void;
  onRecording?: (on: boolean) => void; disabled?: boolean;
}) {
  const { lang } = useChatT();
  const v = voiceT(lang);
  const [mode, setMode] = useState<Mode>("idle");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [secs, setSecs] = useState(0);
  const [micState, setMicState] = useState<MicState>("unknown");
  const [slideCancel, setSlideCancel] = useState(false);
  const [tip, setTip] = useState<string | null>(null);
  const [review, setReview] = useState<{ blob: Blob; seconds: number; url: string } | null>(null);

  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const after = useRef<"send" | "review" | "drop">("send");
  const tick = useRef<number | undefined>(undefined);
  const holdTimer = useRef<number | undefined>(undefined);
  const holdStart = useRef<{ x: number; y: number } | null>(null);
  const skipClick = useRef(false);

  useEffect(() => {
    void readMicState().then(setMicState);
    let status: PermissionStatus | null = null;
    // Follow changes the member makes in the browser's settings while the chat is open.
    void navigator.permissions?.query({ name: "microphone" as PermissionName }).then((p) => {
      status = p;
      p.onchange = () => setMicState(p.state as MicState);
    }).catch(() => {});
    return () => {
      if (status) status.onchange = null;
      window.clearInterval(tick.current);
      window.clearTimeout(holdTimer.current);
      if (rec.current && rec.current.state !== "inactive") { after.current = "drop"; rec.current.stop(); }
    };
  }, []);
  useEffect(() => () => { if (review) URL.revokeObjectURL(review.url); }, [review]);
  useEffect(() => { onRecording?.(mode !== "idle"); }, [mode, onRecording]);

  const finish = useCallback((what: "send" | "review" | "drop") => {
    after.current = what;
    window.clearInterval(tick.current);
    const r = rec.current;
    if (r && r.state !== "inactive") r.stop();
  }, []);
  useEffect(() => { if (secs >= VOICE_MAX_SECONDS && (mode === "tap" || mode === "hold")) finish(mode === "hold" ? "send" : "review"); }, [secs, mode, finish]);

  /** Opens the microphone and starts recording. Shows the help panel instead if the browser says no. */
  const record = useCallback(async (how: "tap" | "hold"): Promise<boolean> => {
    setTip(null);
    if (typeof window !== "undefined" && !window.isSecureContext) { setSheet({ kind: "problem", problem: "insecure" }); return false; }
    const type = voiceType();
    if (!type || !navigator.mediaDevices?.getUserMedia) { setSheet({ kind: "problem", problem: "unsupported" }); return false; }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      setSheet({ kind: "problem", problem: micProblem(e) });
      void readMicState().then(setMicState);
      return false;
    }
    try { localStorage.setItem(SAID_YES, "1"); } catch { /* private mode */ }
    setMicState("granted");
    const r = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 });
    chunks.current = [];
    after.current = "send";
    r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      rec.current = null;
      const seconds = Math.round((Date.now() - started.current) / 1000);
      setSecs(0);
      setSlideCancel(false);
      const blob = new Blob(chunks.current, { type: type.split(";")[0] });
      const what = after.current;
      if (what === "drop" || !chunks.current.length) { setMode("idle"); return; }
      if (seconds < HOLD_MIN_SECONDS) { setMode("idle"); setTip(v("too_short")); return; }
      if (what === "review") { setReview({ blob, seconds, url: URL.createObjectURL(blob) }); setMode("review"); return; }
      setMode("idle");
      onDone(blob, seconds);
    };
    r.start(1000);
    rec.current = r;
    started.current = Date.now();
    setSecs(0);
    setMode(how);
    tick.current = window.setInterval(() => setSecs(Math.round((Date.now() - started.current) / 1000)), 250);
    return true;
  }, [onDone, v]);

  /** Tap on the mic: the short explainer first when the browser is about to ask, else record straight away. */
  const tapMic = () => {
    if (skipClick.current) { skipClick.current = false; return; }
    if (needsExplainer(micState, saidYesBefore())) { setSheet({ kind: "ask" }); return; }
    void record("tap");
  };

  // Press and hold: a hold longer than HOLD_MS records; letting go sends; sliding away cancels.
  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled || !canHold(micState) || e.button !== 0) return;
    holdStart.current = { x: e.clientX, y: e.clientY };
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => {
      skipClick.current = true;
      void record("hold").then((ok) => { if (!ok) skipClick.current = false; });
    }, HOLD_MS);
  };
  const onPointerUpEarly = () => { window.clearTimeout(holdTimer.current); };
  useEffect(() => {
    if (mode !== "hold") return;
    const move = (e: PointerEvent) => {
      const s = holdStart.current;
      if (s) setSlideCancel(Math.hypot(e.clientX - s.x, e.clientY - s.y) > SLIDE_CANCEL_PX);
    };
    const up = (e: PointerEvent) => {
      const s = holdStart.current;
      const away = !!s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > SLIDE_CANCEL_PX;
      finish(away || e.type === "pointercancel" ? "drop" : "send");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [mode, finish]);

  const sendReview = () => {
    if (!review) return;
    const { blob, seconds } = review;
    setReview(null);
    setMode("idle");
    onDone(blob, seconds);
  };
  const dropReview = () => { setReview(null); setMode("idle"); };

  const big = "grid size-12 shrink-0 place-items-center rounded-full text-xl";
  let bar: React.ReactNode;
  if (mode === "idle") {
    bar = (
      <button type="button" onClick={tapMic} onPointerDown={onPointerDown} onPointerUp={onPointerUpEarly} onPointerLeave={onPointerUpEarly}
        onContextMenu={(e) => e.preventDefault()} disabled={disabled} aria-label={v("mic_button")} title={v("mic_button")}
        data-voice="mic" className={`${big} touch-none select-none hover:bg-bg-soft disabled:opacity-50`}>🎤</button>
    );
  } else if (mode === "review" && review) {
    bar = (
      <div role="group" aria-label={v("review")} className="flex min-w-0 flex-1 items-center gap-1 rounded-full bg-bg-soft pl-1">
        <button type="button" onClick={dropReview} aria-label={v("delete")} title={v("delete")} className={`${big} hover:bg-danger-soft`}>🗑</button>
        <audio src={review.url} controls preload="metadata" className="h-10 min-w-0 flex-1" aria-label={v("review")} />
        <button type="button" onClick={sendReview} aria-label={v("send")} title={v("send")} className={`${big} btn btn-primary p-0`}>➤</button>
      </div>
    );
  } else {
    const hold = mode === "hold";
    bar = (
      <div role="status" aria-live="polite" className={`flex min-h-12 min-w-0 flex-1 items-center gap-1 rounded-full pl-3 ${slideCancel ? "bg-bg-soft" : "bg-danger-soft"}`}>
        <span aria-hidden className="size-2.5 shrink-0 animate-pulse rounded-full bg-danger motion-reduce:animate-none" />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold tabular-nums">
          {clock(secs)} <span className="font-normal">{hold ? (slideCancel ? v("hold.cancel") : `${v("hold.release")} · ${v("hold.slide")}`) : v("recording")}</span>
        </span>
        {/* Holding: a big mic under the finger, red while it records, grey when letting go would cancel. */}
        {hold && <span aria-hidden className={`grid size-12 shrink-0 place-items-center rounded-full text-xl text-white ${slideCancel ? "bg-muted" : "bg-danger motion-safe:animate-pulse"}`}>{slideCancel ? "✕" : "🎤"}</span>}
        {!hold && <>
          <button type="button" onClick={() => finish("drop")} aria-label={v("delete")} title={v("delete")} className={`${big} hover:bg-bg`}>🗑</button>
          <button type="button" onClick={() => finish("review")} aria-label={v("stop")} title={v("stop")} className={`${big} hover:bg-bg`}>
            <span aria-hidden className="block size-4 rounded-sm bg-current" />
          </button>
          <button type="button" onClick={() => finish("send")} aria-label={v("send")} title={v("send")} className={`${big} btn btn-primary p-0`}>➤</button>
        </>}
      </div>
    );
  }

  return (
    <>
      {bar}
      {tip && mode === "idle" && (
        <p role="status" className="absolute bottom-full left-0 right-0 mb-1 rounded-xl bg-fg px-3 py-2 text-sm text-bg shadow-lg">
          {tip} <button type="button" onClick={() => setTip(null)} className="ml-1 font-semibold underline">{v("close")}</button>
        </p>
      )}
      {/* On top of everything (the write box is sticky, so the panel is placed on the page itself). */}
      {sheet && typeof document !== "undefined" && createPortal(<MicSheet sheet={sheet} lang={lang} onClose={() => setSheet(null)}
        onGo={() => { setSheet(null); void record("tap"); }} />, document.body)}
    </>
  );
}

/** The bottom panel: "your phone will ask next" before the first recording, or plain steps when the mic can't start. */
function MicSheet({ sheet, lang, onClose, onGo }: { sheet: NonNullable<Sheet>; lang: string; onClose: () => void; onGo: () => void }) {
  const v = voiceT(lang);
  const box = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("[data-first]")?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  const device = typeof navigator === "undefined" ? "desktop" : micDevice(navigator.userAgent, navigator.maxTouchPoints);
  const problem = sheet.kind === "problem" ? sheet.problem : null;
  const title = problem ? v(`${problem}.title`) : v("ask.title");
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); } catch { /* the member can copy from the address bar */ }
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="mic-sheet-h" onClick={(e) => e.stopPropagation()}
        data-voice-sheet={problem ?? "ask"}
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-bg p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-fg shadow-2xl sm:rounded-3xl">
        <div className="flex items-start gap-3">
          <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-primary-soft text-2xl">{problem === "blocked" ? "🔇" : "🎤"}</span>
          <div className="min-w-0">
            <h2 id="mic-sheet-h" className="text-lg font-bold leading-snug">{title}</h2>
            <p className="mt-1 text-sm">{problem ? v(`${problem}.body`) : v("ask.body")}</p>
          </div>
        </div>
        {!problem && <p className="mt-3 rounded-xl bg-bg-soft px-3 py-2 text-sm text-muted">{v("ask.privacy")}</p>}
        {problem === "blocked" && (
          <ol className="mt-4 space-y-2">
            {unblockSteps(device, lang).map((s, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-fg">{i + 1}</span>
                <span className="pt-1">{s}</span>
              </li>
            ))}
          </ol>
        )}
        {problem === "blocked" && device === "inapp" && (
          <button type="button" onClick={copy} className="btn btn-ghost mt-3 min-h-12 w-full border border-line">{copied ? v("copied") : v("copy_link")}</button>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="btn btn-ghost min-h-12 px-5" {...(problem === "unsupported" ? { "data-first": true } : {})}>
            {problem ? v("close") : v("ask.later")}
          </button>
          {problem !== "unsupported" && (
            <button type="button" onClick={onGo} data-first className="btn btn-primary min-h-12 px-5 font-bold">
              {problem ? v("try_again") : v("ask.ok")}
            </button>
          )}
        </div>
        {!problem && <p className="mt-3 text-xs text-muted">{v("tip")}</p>}
      </div>
    </div>
  );
}
