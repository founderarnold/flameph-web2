"use client";
// Pieces of the chat screen added in Phase 3 (0068): files in a message, voice recording, reply quotes and reactions.
import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chatFileUrl, clock, REACTIONS, sizeLabel, voiceType, VOICE_MAX_SECONDS, type AttachmentKind } from "@/lib/chat-media";
import { useChatT } from "@/components/messages/ChatLanguage";

export type Reaction = { message_id: string; user_id: string; emoji: string };

/** A photo, PDF or voice note inside a bubble. Opens through a signed link that lasts an hour. */
export function AttachmentView(props: {
  supabase: SupabaseClient | null; path: string | null | undefined; localUrl?: string; kind: AttachmentKind;
  name?: string | null; size?: number | null; seconds?: number | null; mine: boolean;
}) {
  const { supabase, path, localUrl, kind } = props;
  const { t } = useChatT();
  const [url, setUrl] = useState<string | null>(localUrl ?? null);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Photos load when they come near the screen; voice and PDF links only when tapped.
  useEffect(() => {
    if (url || !supabase || !path || kind !== "image") return;
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") { void chatFileUrl(supabase, path).then((u) => (u ? setUrl(u) : setFailed(true))); return; }
    const io = new IntersectionObserver((e) => {
      if (!e.some((x) => x.isIntersecting)) return;
      io.disconnect();
      void chatFileUrl(supabase, path).then((u) => (u ? setUrl(u) : setFailed(true)));
    }, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [supabase, path, kind, url]);

  const open = async () => {
    if (url) return url;
    if (!supabase || !path) return null;
    const u = await chatFileUrl(supabase, path);
    if (u) setUrl(u); else setFailed(true);
    return u;
  };

  if (failed) return <p className="rounded-xl bg-bg-soft px-3 py-2 text-sm italic text-muted">{t("chat.file_failed")}</p>;

  if (kind === "image") {
    return (
      <div ref={box} className="overflow-hidden rounded-2xl bg-bg-soft">
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer" aria-label={t("chat.open_photo")}>
            {/* eslint-disable-next-line @next/next/no-img-element -- signed private link, not for the image optimizer */}
            <img src={url} alt={t("chat.photo_alt")} loading="lazy" className="block max-h-80 w-auto max-w-full object-contain" />
          </a>
        ) : <div className="grid h-48 w-60 max-w-full place-items-center text-sm text-muted">{t("chat.loading_photo")}</div>}
      </div>
    );
  }
  if (kind === "voice") return <VoicePlayer getUrl={open} seconds={props.seconds ?? null} mine={props.mine} />;
  return (
    <button type="button" onClick={async () => { const u = await open(); if (u) window.open(u, "_blank", "noopener"); }}
      className={`flex min-h-11 w-64 max-w-full items-center gap-3 rounded-2xl px-3 py-2 text-left ${props.mine ? "bg-primary text-primary-fg" : "bg-bg-soft"}`}>
      <span aria-hidden className="text-2xl">📄</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{props.name ?? t("chat.document")}</span>
        <span className="block text-xs opacity-80">PDF{props.size ? ` · ${sizeLabel(props.size)}` : ""} · {t("chat.tap_open")}</span>
      </span>
    </button>
  );
}

function VoicePlayer({ getUrl, seconds, mine }: { getUrl: () => Promise<string | null>; seconds: number | null; mine: boolean }) {
  const { t } = useChatT();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const toggle = async () => {
    if (!audio.current) {
      const u = await getUrl();
      if (!u) return;
      const a = new Audio(u);
      a.addEventListener("timeupdate", () => setAt(a.currentTime));
      a.addEventListener("ended", () => { setPlaying(false); setAt(0); });
      a.addEventListener("pause", () => setPlaying(false));
      a.addEventListener("play", () => setPlaying(true));
      audio.current = a;
    }
    if (audio.current.paused) void audio.current.play().catch(() => setPlaying(false));
    else audio.current.pause();
  };
  useEffect(() => () => audio.current?.pause(), []);
  const total = seconds ?? 0;
  const pct = total ? Math.min(100, (at / total) * 100) : 0;
  return (
    <div className={`flex w-60 max-w-full items-center gap-2 rounded-2xl px-2 py-1 ${mine ? "bg-primary text-primary-fg" : "bg-bg-soft"}`}>
      <button type="button" onClick={toggle} aria-label={playing ? t("chat.voice_pause") : t("chat.voice_play")}
        className="grid size-11 shrink-0 place-items-center rounded-full text-xl">{playing ? "⏸" : "▶"}</button>
      <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-current/20"><span className="block h-full bg-current" style={{ width: `${pct}%` }} /></span>
      <span className="w-10 shrink-0 text-right text-xs tabular-nums">{clock(playing || at ? at : total)}</span>
    </div>
  );
}

/** Record a voice note: tap to start, tap Send to finish (or Cancel). Stops by itself at 5 minutes. */
export function VoiceRecorder({ onDone, onError, onRecording, disabled }: {
  onDone: (blob: Blob, seconds: number) => void; onError: (code: string) => void; onRecording?: (on: boolean) => void; disabled?: boolean;
}) {
  const { t } = useChatT();
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const keep = useRef(true);
  const tick = useRef<number | undefined>(undefined);
  const supported = typeof window !== "undefined" && !!voiceType() && !!navigator.mediaDevices?.getUserMedia;

  const stop = (send: boolean) => {
    keep.current = send;
    window.clearInterval(tick.current);
    if (rec && rec.state !== "inactive") rec.stop();
  };
  useEffect(() => () => { window.clearInterval(tick.current); }, []);
  useEffect(() => { if (secs >= VOICE_MAX_SECONDS) stop(true); });

  const start = async () => {
    const type = voiceType();
    if (!type) return onError("file_type");
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return onError("mic_blocked"); }
    const r = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 });
    chunks.current = [];
    keep.current = true;
    r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const seconds = Math.round((Date.now() - started.current) / 1000);
      setRec(null); setSecs(0); onRecording?.(false);
      if (keep.current && seconds >= 1 && chunks.current.length) onDone(new Blob(chunks.current, { type: type.split(";")[0] }), seconds);
    };
    r.start(1000);
    started.current = Date.now();
    setRec(r);
    onRecording?.(true);
    tick.current = window.setInterval(() => setSecs(Math.round((Date.now() - started.current) / 1000)), 500);
  };

  if (!supported) return null;
  if (!rec) {
    return (
      <button type="button" onClick={start} disabled={disabled} aria-label={t("chat.voice_record")}
        className="grid size-12 shrink-0 place-items-center rounded-full text-xl hover:bg-bg-soft disabled:opacity-50">🎤</button>
    );
  }
  return (
    <div role="status" className="flex flex-1 items-center gap-2 rounded-full bg-danger-soft px-3">
      <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-danger" />
      <span className="flex-1 text-sm font-semibold tabular-nums">{t("chat.recording")} {clock(secs)}</span>
      <button type="button" onClick={() => stop(false)} className="min-h-11 px-2 text-sm font-semibold underline">{t("chat.cancel")}</button>
      <button type="button" onClick={() => stop(true)} className="btn btn-primary min-h-11 rounded-full px-4 text-sm font-bold">{t("chat.send")}</button>
    </div>
  );
}

/** The quoted message above a reply (in the bubble, and above the write box while replying). */
export function ReplyQuote({ who, text, onJump, onClose }: { who: string; text: string; onJump?: () => void; onClose?: () => void }) {
  const { t } = useChatT();
  const inner = (
    <>
      <span className="block text-xs font-bold">{who}</span>
      <span className="line-clamp-2 block text-sm opacity-80">{text}</span>
    </>
  );
  return (
    <div className="flex items-stretch gap-2 rounded-xl border-l-4 border-flame bg-bg-soft/80 px-3 py-1.5 text-left text-fg">
      {onJump ? <button type="button" onClick={onJump} className="min-h-12 min-w-0 flex-1 text-left">{inner}</button> : <span className="min-w-0 flex-1">{inner}</span>}
      {onClose && <button type="button" onClick={onClose} aria-label={t("chat.reply_stop")} className="grid min-h-11 min-w-11 place-items-center text-lg">✕</button>}
    </div>
  );
}

/** Reactions under a bubble: one chip per emoji with a count; mine is outlined. Tapping mine takes it back. */
export function ReactionChips({ list, me, onTap, big }: { list: Reaction[]; me: string; onTap: (emoji: string) => void; big?: boolean }) {
  const { t } = useChatT();
  if (!list.length) return null;
  const counts = new Map<string, number>();
  for (const r of list) counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1);
  const mine = list.find((r) => r.user_id === me)?.emoji;
  return (
    <span className="mt-1 inline-flex flex-wrap gap-1">
      {[...counts].map(([e, n]) => (
        <button key={e} type="button" onClick={() => onTap(e)} aria-pressed={mine === e}
          aria-label={`${e} ${n}${mine === e ? `, ${t("chat.react_yours")}` : ""}`}
          className={`inline-flex ${big ? "min-h-12 min-w-12 justify-center" : "min-h-8"} items-center gap-0.5 rounded-full border px-2 text-sm ${mine === e ? "border-primary bg-primary-soft" : "border-line bg-bg"}`}>
          <span aria-hidden>{e}</span>{n > 1 && <span className="text-xs font-semibold">{n}</span>}
        </button>
      ))}
    </span>
  );
}

/** The "⋯" menu for one message: react, reply, copy, and for your own: edit (15 minutes) and remove. */
export function MessageMenu(props: {
  mine: boolean; canEdit: boolean; canRemove: boolean; myReaction?: string;
  onReact: (emoji: string | null) => void; onReply: () => void; onCopy: () => void; onEdit: () => void; onRemove: () => void; onClose: () => void;
  /** Group chats (0070): no Reply in a channel for readers, other words for Remove, and admin-only items (Hide). */
  canReply?: boolean; removeNote?: string; extra?: { label: string; icon: string; onClick: () => void }[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useChatT();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) props.onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") props.onClose(); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  });
  const item = "flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm font-semibold hover:bg-bg-soft";
  return (
    <div ref={ref} role="menu" aria-label={t("chat.message_options")}
      className={`absolute z-30 mt-1 w-64 overflow-hidden rounded-2xl border border-line bg-bg shadow-xl ${props.mine ? "right-0" : "left-0"}`}>
      <div className="flex justify-between border-b border-line px-1 py-1" role="group" aria-label={t("chat.react")}>
        {REACTIONS.map((e) => (
          <button key={e} type="button" role="menuitemradio" onClick={() => props.onReact(props.myReaction === e ? null : e)} aria-checked={props.myReaction === e}
            aria-label={`${t("chat.react")} ${e}`} className={`grid size-9 place-items-center rounded-full text-xl ${props.myReaction === e ? "bg-primary-soft" : "hover:bg-bg-soft"}`}>{e}</button>
        ))}
      </div>
      {props.canReply !== false && <button type="button" role="menuitem" className={item} onClick={props.onReply}><span aria-hidden>↩️</span> {t("chat.reply")}</button>}
      <button type="button" role="menuitem" className={item} onClick={props.onCopy}><span aria-hidden>📋</span> {t("chat.copy")}</button>
      {props.canEdit && <button type="button" role="menuitem" className={item} onClick={props.onEdit}><span aria-hidden>✏️</span> {t("chat.edit")}</button>}
      {props.extra?.map((x) => <button key={x.label} type="button" role="menuitem" className={item} onClick={x.onClick}><span aria-hidden>{x.icon}</span> {x.label}</button>)}
      {props.canRemove && (confirm ? (
        <div className="space-y-1 border-t border-line p-2">
          <p className="text-xs text-muted">{props.removeNote ?? t("chat.remove_confirm")}</p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-outline min-h-11 flex-1 text-sm" onClick={() => setConfirm(false)}>{t("chat.keep")}</button>
            <button type="button" role="menuitem" className="btn min-h-11 flex-1 bg-danger text-sm text-white" onClick={props.onRemove}>{t("chat.remove")}</button>
          </div>
        </div>
      ) : <button type="button" role="menuitem" className={`${item} text-danger`} onClick={() => setConfirm(true)}><span aria-hidden>🗑️</span> {t("chat.remove")}</button>)}
    </div>
  );
}
