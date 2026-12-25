"use client";
// A richer chat, like the top messengers (owner, 25 Dec 2026). Small pieces used by the chat screen:
// - MessageText: web links in a message can be tapped (they open in a new tab, never with our sign-in attached);
// - ChatWallpaper: the chat background picker (Plain, FLAME warm, Sky, Leaf, Night), kept on this phone only;
// - EmojiButton: the smiley in the write box, with popular emoji and your recent ones first.
// See src/lib/chat-rich.ts for the rules. No database change.
import { Fragment, useEffect, useRef, useState } from "react";
import {
  DOUBLE_TAP_MS, SWIPE_MAX_PX, SWIPE_REPLY_PX, EMOJI_GROUPS, WALLPAPERS, addRecentEmoji, linkParts, readRecentEmoji, readWallpaper, saveWallpaper, type WallpaperId,
} from "@/lib/chat-rich";

/** The message words with tap-able links. Links are underlined, open in a new tab, and carry no sign-in or referrer. */
export function MessageText({ text, onDark }: { text: string; onDark?: boolean }) {
  return (
    <>
      {linkParts(text).map((p, i) => p.kind === "link"
        ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow ugc" data-chat-link
            className={`break-all font-semibold underline underline-offset-2 ${onDark ? "text-primary-fg" : "text-primary"}`}>{p.text}</a>
        : <Fragment key={i}>{p.text}</Fragment>)}
    </>
  );
}

/** Reads this chat's background once the page is on the phone (the server draws FLAME warm first). */
export function useWallpaper(chat: string): [WallpaperId, (id: WallpaperId, everyChat: boolean) => void] {
  const [wall, setWall] = useState<WallpaperId>("flame");
  useEffect(() => { setWall(readWallpaper(chat)); }, [chat]);
  return [wall, (id, everyChat) => { saveWallpaper(chat, id, everyChat); setWall(id); }];
}

/** The "Background" button and its small panel of choices. */
export function WallpaperPicker({ value, onPick }: { value: WallpaperId; onPick: (id: WallpaperId, everyChat: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [every, setEvery] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useAway(ref, open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog" data-wall-button
        aria-label="Chat background" title="Chat background"
        className="grid size-11 place-items-center rounded-full border border-line text-lg hover:border-primary">
        <span aria-hidden>🎨</span>
      </button>
      {open && (
        <div role="dialog" aria-label="Chat background" data-wall-panel
          className="absolute bottom-full left-0 z-40 mb-2 w-[19rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-bg p-3 shadow-xl">
          <p className="mb-2 text-sm font-bold">Chat background</p>
          <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Pick a background">
            {WALLPAPERS.map((w) => (
              <button key={w.id} type="button" role="radio" aria-checked={value === w.id} onClick={() => onPick(w.id, every)}
                className={`flex flex-col items-center gap-1 rounded-xl p-1 text-[11px] font-semibold ${value === w.id ? "ring-2 ring-primary" : ""}`}>
                <span aria-hidden className={`chat-wall chat-wall-${w.id} block h-12 w-full rounded-lg border border-line`} />
                {w.name}
              </button>
            ))}
          </div>
          <label className="mt-3 flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} className="size-5" />
            Use for all my chats
          </label>
          <p className="text-xs text-muted">Saved on this phone only. The other person keeps their own background.</p>
        </div>
      )}
    </div>
  );
}

/** The smiley button in the write box. Tapping an emoji puts it where the cursor is; the panel stays open for more. */
export function EmojiButton({ onPick, label = "Emoji" }: { onPick: (emoji: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) setRecent(readRecentEmoji()); }, [open]);
  useAway(ref, open, () => setOpen(false));
  const pick = (e: string) => { setRecent((r) => addRecentEmoji(r, e)); onPick(e); };
  const groups = recent.length ? [{ name: "Recent", list: recent }, ...EMOJI_GROUPS] : EMOJI_GROUPS;
  return (
    <div ref={ref} className="shrink-0">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog" aria-label={label} title={label} data-emoji-button
        className={`grid size-12 place-items-center rounded-full text-primary hover:bg-bg-soft ${open ? "bg-primary-soft" : ""}`}>
        <svg aria-hidden viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><circle cx="12" cy="12" r="9.5" /><path d="M8 14.5c1 1.3 2.4 2 4 2s3-.7 4-2" /><path d="M9 9.5h.01M15 9.5h.01" strokeWidth={3} /></svg>
      </button>
      {open && (
        <div role="dialog" aria-label="Pick an emoji" data-emoji-panel
          className="absolute bottom-full left-0 z-40 mb-2 max-h-72 w-[20rem] max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-bg p-2 shadow-xl">
          {groups.map((g) => (
            <section key={g.name} aria-label={g.name} className="mb-1">
              <p className="sticky top-0 bg-bg px-1 py-1 text-xs font-bold text-muted">{g.name}</p>
              <div className="grid grid-cols-8 gap-0.5">
                {g.list.map((e) => (
                  <button key={`${g.name}-${e}`} type="button" onClick={() => pick(e)} aria-label={e}
                    className="grid size-9 place-items-center rounded-lg text-2xl hover:bg-bg-soft">{e}</button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

/** Close a panel on a tap outside it or the Escape key. */
function useAway(ref: React.RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [ref, open, close]);
}

/**
 * One message row that can be slid to the right to reply (phones, like WhatsApp and Telegram) and double tapped for a
 * heart (like Messenger). A mouse or keyboard never slides it; the ⋯ menu keeps Reply and the reactions for everyone.
 */
export function SwipeRow({ children, onReply, onDoubleTap, className }: {
  children: React.ReactNode; onReply?: () => void; onDoubleTap?: () => void; className?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const moved = useRef(0);
  const lastTap = useRef(0);
  const [dx, setDx] = useState(0);
  const set = (v: number) => { moved.current = v; setDx(v); };
  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch" || !onReply) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const x = e.clientX - s.x, y = e.clientY - s.y;
    // Scrolling up or down wins: only a mostly sideways slide to the right moves the bubble.
    if (moved.current === 0 && (Math.abs(y) > 12 || x < 0)) { start.current = null; return; }
    if (x > 6) set(Math.min(SWIPE_MAX_PX, x * 0.75));
  };
  const onEnd = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (s && s.id === e.pointerId && moved.current >= SWIPE_REPLY_PX * 0.75) {
      try { navigator.vibrate?.(15); } catch { /* not allowed */ }
      onReply?.();
    }
    if (moved.current) { set(0); return; }
    // A double tap (not on a link or a button) adds the heart.
    const target = e.target as HTMLElement;
    if (!onDoubleTap || target.closest("a, button, audio, input, textarea")) return;
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) { lastTap.current = 0; onDoubleTap(); } else lastTap.current = now;
  };
  return (
    <div className={`relative ${className ?? ""}`}>
      {dx > 0 && (
        <span aria-hidden data-swipe-arrow className="pointer-events-none absolute left-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-bg-soft text-lg text-primary"
          style={{ opacity: Math.min(1, dx / SWIPE_REPLY_PX) }}>↩</span>
      )}
      <div ref={row} data-swipe data-swiping={dx ? "" : undefined} style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onEnd} onPointerCancel={() => { start.current = null; set(0); }}>
        {children}
      </div>
    </div>
  );
}
