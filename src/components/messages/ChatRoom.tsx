"use client";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { sendMessage, sendMessageLive, type LiveMessage } from "@/app/account/message-actions";
import { playChatSound } from "@/lib/chat-sound";
import { ChatSoundToggle, OPEN_CHAT } from "@/components/messages/ChatSounds";
import { MESSAGE_MAX, MSG_ERRORS } from "@/lib/messages";
import { SCAM_TEXT, scamHint } from "@/lib/scam-check";

// The live conversation screen (FLAME PH Chat, Phase 1, 0066):
// - new messages and "Seen" arrive the moment they are saved (Supabase Realtime; row level security means only the two
//   members ever receive them), with a catch-up read after a reconnect or when the phone wakes up;
// - Send shows the bubble at once ("Sending"), then "Sent" and "Seen"; a failed send shows Retry. Each message carries a
//   client id, so a retry or a double tap never makes two messages;
// - the half-written message is kept on this phone until it is sent;
// - "Load earlier messages" reads older pages; the screen opens at the first message not yet read;
// - "<name> is typing..." over a private channel only the two members may join (nothing saved);
// - a warning under messages that ask for payment outside an official order, or for a code or PIN.
// Without the script (or before it loads), the form still posts to the server like before.

type Status = "sending" | "sent" | "failed";
type Item = LiveMessage & { status: Status; error?: string };

const PAGE = 50;
const TZ = "Asia/Manila";
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-PH", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
function dayLabel(iso: string) {
  const k = dayKey(iso);
  const now = Date.now();
  if (k === dayKey(new Date(now).toISOString())) return "Today";
  if (k === dayKey(new Date(now - 864e5).toISOString())) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-PH", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", year: "numeric" });
}
const draftKey = (id: string) => `flameph_draft_${id}`;
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
  : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16)));

function merge(list: Item[], incoming: Item[]): Item[] {
  const out = [...list];
  for (const m of incoming) {
    const i = out.findIndex((x) => x.id === m.id || (m.client_id && x.client_id === m.client_id && x.sender_id === m.sender_id));
    if (i >= 0) out[i] = { ...out[i], ...m, status: "sent", error: undefined };
    else out.push(m);
  }
  return out.sort((a, b) => (a.status === "sent" ? 0 : 1) - (b.status === "sent" ? 0 : 1) || a.created_at.localeCompare(b.created_at));
}

// "The bottom" of a chat is the newest message sitting just above the write box, never the end of the page: the page
// footer is below the chat, and scrolling to the end of the page hid the conversation behind it (owner, 22 Dec 2026).
function writeBoxTop() {
  const f = document.querySelector<HTMLElement>("[data-chat-composer]");
  if (!f) return window.innerHeight;
  const pinned = window.innerHeight - (parseFloat(getComputedStyle(f).bottom) || 0) - f.offsetHeight; // where the sticky box sits
  return Math.min(pinned, f.getBoundingClientRect().top);
}
/** How far the newest message is below (positive) or above (negative) its place just over the write box. */
function newestGap() {
  const list = document.getElementById("chat-messages");
  return list ? list.getBoundingClientRect().bottom - (writeBoxTop() - 12) : 0;
}
const nearBottom = () => newestGap() <= 160;
function toBottom(smooth = true) {
  const gap = newestGap();
  if (Math.abs(gap) > 2) window.scrollTo({ top: Math.max(0, window.scrollY + gap), behavior: smooth ? "smooth" : "auto" });
}

export function ChatRoom(props: {
  conversationId: string; me: string; otherName: string;
  initial: LiveMessage[]; hasOlder: boolean; theirReadAt: string | null; myReadAtBefore: string | null;
  canSend: boolean; startText?: string; orderNote?: string; serverError?: string | null; backPath: string;
}) {
  const { conversationId: conv, me, otherName } = props;
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<Item[]>(() => props.initial.map((m) => ({ ...m, status: "sent" as const })));
  const [hasOlder, setHasOlder] = useState(props.hasOlder);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [seenAt, setSeenAt] = useState(props.theirReadAt);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState(props.startText ?? "");
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const [live, setLive] = useState(false);
  const liveRef = useRef(false);
  liveRef.current = live;
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const lastTypingSent = useRef(0);
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // The half-written message stays on this phone (a topic's starting text wins over an old draft).
  useEffect(() => {
    if (props.startText) return;
    try { const d = localStorage.getItem(draftKey(conv)); if (d) setText(d); } catch { /* private mode */ }
  }, [conv, props.startText]);
  useEffect(() => {
    try { if (text.trim()) localStorage.setItem(draftKey(conv), text); else localStorage.removeItem(draftKey(conv)); } catch { /* private mode */ }
  }, [conv, text]);

  // Open at the first unread message, or at the newest.
  useLayoutEffect(() => {
    const first = document.getElementById("first-unread") ?? document.getElementById("latest");
    if (first?.id === "first-unread") first.scrollIntoView({ block: "center" });
    else toBottom(false);
  }, []);


  useEffect(() => {
    const on = () => setAwayFromBottom(!nearBottom());
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);


  const markRead = useRef(0);
  const readNow = useCallback(() => {
    if (!supabase || document.visibilityState !== "visible" || Date.now() - markRead.current < 1500) return;
    markRead.current = Date.now();
    void supabase.rpc("mark_conversation_read", { p_conversation: conv });
  }, [supabase, conv]);

  // Anything saved since the newest message on screen (after a reconnect, or when the phone wakes up).
  const catchUp = useCallback(async () => {
    if (!supabase) return;
    const sent = itemsRef.current.filter((m) => m.status === "sent");
    const newest = sent.length ? sent[sent.length - 1].created_at : null;
    let q = supabase.from("direct_messages").select("id, sender_id, body, created_at, hidden_at, client_id").eq("conversation_id", conv).order("created_at", { ascending: true }).limit(200);
    if (newest) q = q.gt("created_at", newest);
    const [{ data }, { data: c }] = await Promise.all([q, supabase.from("conversations").select("member_a, a_read_at, b_read_at").eq("id", conv).maybeSingle()]);
    if (data?.length) {
      const wasNear = nearBottom();
      setItems((l) => merge(l, (data as LiveMessage[]).map((m) => ({ ...m, status: "sent" }))));
      if ((data as LiveMessage[]).some((m) => m.sender_id !== me)) readNow();
      if (wasNear) requestAnimationFrame(() => toBottom());
    }
    if (c) setSeenAt(c.member_a === me ? c.b_read_at : c.a_read_at);
  }, [supabase, conv, me, readNow]);

  // This chat is open: the app-wide alert stays quiet for it (ChatRoom plays its own sound).
  useEffect(() => {
    OPEN_CHAT.id = conv;
    return () => { if (OPEN_CHAT.id === conv) OPEN_CHAT.id = null; };
  }, [conv]);

  // Live updates.
  useEffect(() => {
    if (!supabase) return;
    let stop = false;
    const subscribe = async () => {
      const { data } = await supabase.auth.getSession();
      if (stop) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      const ch = supabase.channel(`conversation:${conv}`, { config: { private: true, broadcast: { self: false } } })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "direct_messages", filter: `conversation_id=eq.${conv}` }, (p) => {
          const m = p.new as LiveMessage;
          const wasNear = nearBottom();
          setItems((l) => merge(l, [{ ...m, status: "sent" }]));
          if (m.sender_id !== me) { setTyping(false); readNow(); if (!itemsRef.current.some((x) => x.id === m.id)) playChatSound("message"); }
          if (wasNear || m.sender_id === me) requestAnimationFrame(() => toBottom());
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "direct_messages", filter: `conversation_id=eq.${conv}` }, (p) => {
          const m = p.new as LiveMessage;
          setItems((l) => l.map((x) => (x.id === m.id ? { ...x, hidden_at: m.hidden_at } : x)));
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations", filter: `id=eq.${conv}` }, (p) => {
          const c = p.new as { member_a: string; a_read_at: string | null; b_read_at: string | null };
          setSeenAt(c.member_a === me ? c.b_read_at : c.a_read_at);
        })
        .on("broadcast", { event: "typing" }, (p) => {
          if ((p.payload as { u?: string })?.u === me) return;
          setTyping(true);
          window.clearTimeout(typingTimer.current);
          typingTimer.current = window.setTimeout(() => setTyping(false), 5000);
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") { setLive(true); void catchUp(); }
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setLive(false);
        });
      channelRef.current = ch;
    };
    void subscribe();
    const wake = () => { if (document.visibilityState === "visible") { void catchUp(); readNow(); } };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    // Safety net when the live connection is down: check every 20 seconds while the screen is on.
    const net = window.setInterval(() => { if (liveRef.current || document.visibilityState !== "visible") return; void catchUp(); }, 20000);
    return () => {
      stop = true;
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.clearInterval(net);
      window.clearTimeout(typingTimer.current);
      if (channelRef.current) void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    };
  }, [supabase, conv, me, catchUp, readNow]);

  const sendTyping = () => {
    const ch = channelRef.current;
    if (!ch || !live || Date.now() - lastTypingSent.current < 3000) return;
    lastTypingSent.current = Date.now();
    void ch.send({ type: "broadcast", event: "typing", payload: { u: me } });
  };

  const deliver = async (item: Item) => {
    const res = await sendMessageLive(conv, item.body, item.client_id!).catch(() => ({ ok: false as const, code: "failed" }));
    if (res.ok) { setItems((l) => merge(l, [{ ...res.message, status: "sent" }])); playChatSound("sent"); }
    else setItems((l) => l.map((x) => (x.client_id === item.client_id ? { ...x, status: "failed", error: MSG_ERRORS[res.code] ?? MSG_ERRORS.failed } : x)));
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    const item: Item = { id: `local-${newId()}`, client_id: newId(), sender_id: me, body: body.slice(0, MESSAGE_MAX), created_at: new Date().toISOString(), hidden_at: null, status: "sending" };
    setItems((l) => [...l, item]);
    setText("");
    requestAnimationFrame(() => { toBottom(); boxRef.current?.focus({ preventScroll: true }); });
    void deliver(item);
  };
  const retry = (item: Item) => {
    setItems((l) => l.map((x) => (x.client_id === item.client_id ? { ...x, status: "sending", error: undefined } : x)));
    void deliver(item);
  };

  const loadOlder = async () => {
    if (!supabase || loadingOlder) return;
    const oldest = itemsRef.current.find((m) => m.status === "sent");
    if (!oldest) return;
    setLoadingOlder(true);
    const before = document.documentElement.scrollHeight;
    const { data } = await supabase.from("direct_messages").select("id, sender_id, body, created_at, hidden_at, client_id")
      .eq("conversation_id", conv).lt("created_at", oldest.created_at).order("created_at", { ascending: false }).limit(PAGE);
    const rows = ((data ?? []) as LiveMessage[]).reverse();
    setItems((l) => merge(l, rows.map((m) => ({ ...m, status: "sent" }))));
    setHasOlder(rows.length === PAGE);
    setLoadingOlder(false);
    requestAnimationFrame(() => window.scrollBy({ top: document.documentElement.scrollHeight - before }));
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends on a computer; on a phone Enter makes a new line and the Send button sends.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
    }
  };

  const lastMineSent = [...items].reverse().find((m) => m.sender_id === me && m.status === "sent");
  const firstUnreadId = items.find((m) => m.status === "sent" && m.sender_id !== me && (!props.myReadAtBefore || m.created_at > props.myReadAtBefore))?.id ?? null;
  let prevDay = "";

  return (
    <>
      <section aria-label={`Conversation with ${otherName}`} className="card space-y-3 p-3">
        {hasOlder && (
          <button type="button" onClick={loadOlder} disabled={loadingOlder} className="btn btn-outline min-h-11 w-full text-sm">
            {loadingOlder ? "Loading…" : "Load earlier messages"}
          </button>
        )}
        {items.length === 0 && <p className="p-2 text-sm text-muted">Say hello. Only you and {otherName} can read this conversation.</p>}
        <ol ref={listRef} id="chat-messages" className="space-y-2" aria-live="polite" aria-relevant="additions">
          {items.map((m, i) => {
            const mine = m.sender_id === me;
            const day = dayKey(m.created_at);
            const showDay = day !== prevDay;
            prevDay = day;
            const hint = !mine && !m.hidden_at ? scamHint(m.body) : null;
            const seen = mine && m === lastMineSent && seenAt && seenAt >= m.created_at;
            const isLast = i === items.length - 1;
            return (
              <li key={m.client_id ?? m.id} id={isLast ? "latest" : m.id === firstUnreadId ? "first-unread" : undefined} className="scroll-mt-24 scroll-mb-40">
                {showDay && <p className="my-2 text-center text-xs font-semibold text-muted"><span className="rounded-full bg-bg-soft px-3 py-1">{dayLabel(m.created_at)}</span></p>}
                {m.id === firstUnreadId && i > 0 && <p className="my-2 flex items-center gap-2 text-xs font-bold text-flame"><span className="h-px flex-1 bg-flame/40" />New messages<span className="h-px flex-1 bg-flame/40" /></p>}
                <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] ${mine ? "text-right" : ""}`}>
                    <p className={`whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-left ${m.hidden_at ? "bg-bg-soft italic text-muted" : mine ? `bg-primary text-primary-fg ${m.status === "failed" ? "opacity-70" : ""}` : "bg-bg-soft"}`}>
                      <span className="sr-only">{mine ? "You" : otherName}: </span>
                      {m.hidden_at ? "A moderator hid this message." : m.body}
                    </p>
                    {hint && <p role="note" className="mt-1 rounded-xl border border-warn/40 bg-warn-soft px-3 py-2 text-left text-xs font-semibold">⚠️ {SCAM_TEXT[hint]}</p>}
                    <p className={`mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted ${mine ? "justify-end" : ""}`}>
                      {m.status === "sent" && <time dateTime={m.created_at}>{timeOf(m.created_at)}</time>}
                      {mine && m.status === "sending" && <span>Sending…</span>}
                      {mine && m.status === "sent" && (seen ? <span aria-label="Seen">✓✓ Seen</span> : <span aria-label="Sent">✓ Sent</span>)}
                      {mine && m.status === "failed" && (
                        <span className="inline-flex flex-wrap items-center gap-2 text-danger">
                          <span role="alert">{m.error ?? MSG_ERRORS.failed}</span>
                          <button type="button" onClick={() => retry(m)} className="inline-flex min-h-11 items-center font-bold underline">Retry</button>
                        </span>
                      )}
                      {!mine && !m.hidden_at && m.status === "sent" && (
                        <Link href={`/report?${new URLSearchParams({ type: "message", id: m.id, back: props.backPath })}`} className="inline-flex min-h-11 items-center underline" aria-label={`Report this message from ${otherName}`}>Report</Link>
                      )}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <p className="min-h-5 text-sm italic text-muted" aria-live="polite">{typing ? `${otherName} is typing…` : ""}</p>
      </section>

      {awayFromBottom && (
        <button type="button" onClick={() => toBottom()} aria-label="Jump to the newest message"
          className="fixed bottom-[calc(var(--bottom-bar)+7rem)] right-4 z-30 grid size-12 place-items-center rounded-full bg-primary text-xl text-primary-fg shadow-lg">↓</button>
      )}

      {props.canSend && (
        <form id="write" action={sendMessage} onSubmit={submit} data-chat-composer
          className="card sticky bottom-[var(--bottom-bar)] z-20 scroll-mt-24 space-y-2 p-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]"
          aria-describedby={props.serverError ? "send-error" : undefined}>
          <input type="hidden" name="conversation_id" value={conv} />
          <label htmlFor="body" className="sr-only">Your message</label>
          {props.orderNote && <p className="rounded-xl bg-bg-soft p-3 text-xs text-muted">{props.orderNote}</p>}
          {props.serverError && <p id="send-error" role="alert" className="rounded-xl bg-danger-soft p-3 text-sm font-semibold text-danger">{props.serverError}</p>}
          <div className="flex items-end gap-2">
            <textarea ref={boxRef} id="body" name="body" rows={props.startText ? 6 : 1} required maxLength={MESSAGE_MAX}
              value={text} onChange={(e) => { setText(e.target.value); sendTyping(); }} onKeyDown={onKey}
              placeholder={`Write to ${otherName}…`} enterKeyHint="enter"
              className="input max-h-40 min-h-11 w-full flex-1 resize-none text-[16px] [field-sizing:content]" />
            <button type="submit" disabled={!text.trim()} aria-label="Send"
              className="btn btn-primary grid min-h-11 min-w-11 shrink-0 place-items-center rounded-full px-4 font-bold disabled:opacity-50">Send</button>
          </div>
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-muted">Be careful with anyone who asks you to pay first or to share a password or one-time code. FLAME PH never asks for these.</p>
            <ChatSoundToggle className="-my-2 shrink-0" />
          </div>
        </form>
      )}
    </>
  );
}
