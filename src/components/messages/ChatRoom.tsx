"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/browser";
import { sendMessage, sendMessageLive, type LiveMessage } from "@/app/account/message-actions";
import { attachmentLabel, EDIT_MINUTES, FILE_MAX, forgetChatFile, kindFor, shrinkPhoto, uploadChatFile, type Attachment } from "@/lib/chat-media";
import { askRecount } from "@/lib/live-counts";
import { AttachmentView, MessageMenu, ReactionChips, ReplyQuote, VoiceRecorder, type Reaction } from "@/components/messages/ChatExtras";
import { playChatSound } from "@/lib/chat-sound";
import { ChatSoundToggle, OPEN_CHAT } from "@/components/messages/ChatSounds";
import { LIVE_COLS, LIVE_COLS_V3, MESSAGE_MAX, MSG_ERRORS, msgErrorCode } from "@/lib/messages";
import { SCAM_TEXT, scamHint } from "@/lib/scam-check";
import { fillReply, matchShortcut, type SavedReply } from "@/lib/team-inbox";
import { TranslateButton, useChatT } from "@/components/messages/ChatLanguage";
import { makeChatMeter, type ChatMeter } from "@/lib/chat-metrics";
import { CALL_LOG_COLS, CALLS_CHANGED_EVENT, callLineFor, callsBetween, type CallLog } from "@/lib/call-lines";
import { START_CALL_EVENT, type StartCallDetail } from "@/lib/calls";
import { EmojiButton, MessageText, SwipeRow, WallpaperPicker, useWallpaper } from "@/components/messages/ChatRich";
import { DOUBLE_TAP_EMOJI, bigEmojiCount, insertAt } from "@/lib/chat-rich";

// The live conversation screen (FLAME PH Chat, Phase 1, 0066):
// - new messages and "Seen" arrive the moment they are saved (Supabase Realtime; row level security means only the two
//   members ever receive them), with a catch-up read after a reconnect or when the phone wakes up;
// - Send shows the bubble at once ("Sending"), then "Sent" and "Seen"; a failed send shows Retry. Each message carries a
//   client id, so a retry or a double tap never makes two messages;
// - the half-written message is kept on this phone until it is sent;
// - "Load earlier messages" reads older pages; the screen opens at the first message not yet read;
// - "<name> is typing..." over a private channel only the two members may join (nothing saved);
// - a warning under messages that ask for payment outside an official order, or for a code or PIN.
// Phase 3 (0068, when `comforts` is on): photos, PDFs and voice notes; reply to one message; reactions; edit within
// 15 minutes; remove for both. Edits and removals arrive live; reactions are announced over the private channel.
// Without the script (or before it loads), the form still posts to the server like before.
// Launch (0073): `live={false}` (the Phase 1 switch is off) skips the live connection and "is typing"; the chat then
// checks for new messages every 20 seconds. `measure` (pilot measuring on) times each send until it comes back live.

type Status = "sending" | "sent" | "failed";
/** A file waiting to go: picked or recorded on this phone, uploaded when Send is tapped (and only once, even on Retry). */
type Pending = { blob: Blob; kind: Attachment["kind"]; name: string | null; seconds: number | null; localUrl: string };
type Item = LiveMessage & { status: Status; error?: string; upload?: Pending; localUrl?: string };
/** Error codes that have a word in the chat word file (Phase 6); the others stay in English from MSG_ERRORS. */
const ERR_WORD: Record<string, string> = {
  attachment_missing: "chat.err_attachment", file_type: "chat.err_file_type", file_too_big: "chat.err_too_big",
  mic_blocked: "chat.err_mic", edit_too_late: "chat.err_edit_late", under_review: "chat.err_under_review", message_rate_limit: "chat.too_fast",
};

const PAGE = 50;
/** Messages from the same person this close together are drawn as one group. */
const GROUP_MS = 5 * 60 * 1000;
const TZ = "Asia/Manila";
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-PH", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
function dayLabel(iso: string, t: (k: string) => string) {
  const k = dayKey(iso);
  const now = Date.now();
  if (k === dayKey(new Date(now).toISOString())) return t("chat.today");
  if (k === dayKey(new Date(now - 864e5).toISOString())) return t("chat.yesterday");
  return new Date(iso).toLocaleDateString("en-PH", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", year: "numeric" });
}
const draftKey = (id: string) => `flameph_draft_${id}`;
/** Older versions kept drafts on the phone for good (localStorage): remove them once. */
function clearOldDrafts() {
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k?.startsWith("flameph_draft_")) localStorage.removeItem(k); } } catch { /* private mode */ }
}
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
  : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16)));

function merge(list: Item[], incoming: Item[]): Item[] {
  const out = [...list];
  for (const m of incoming) {
    const i = out.findIndex((x) => x.id === m.id || (m.client_id && x.client_id === m.client_id && x.sender_id === m.sender_id));
    if (i >= 0) out[i] = { ...out[i], ...m, status: "sent", error: undefined, upload: undefined };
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
  /** One-to-one voice calls (Phase 7): a Call button shown next to Send, under the message box. */
  callButton?: ReactNode;
  /** Phase 7 Step 6: this chat's calls, shown as lines between the messages ("Missed call", "Call ended · 4 min"). */
  calls?: CallLog[];
  canSend: boolean; startText?: string; orderNote?: string; serverError?: string | null; backPath: string;
  comforts?: boolean; initialReactions?: Reaction[];
  /**
   * Team inbox (0071): the business's team, by member id -> first name. Their messages sit on "our" side with the
   * name on top, so the team can tell who said what. The customer never gets this.
   */
  team?: Record<string, string>;
  /**
   * Business chat, customer's side (owner's choice, 23 Dec 2026): the first name of the staff member who wrote each
   * reply, shown over their bubble ("Ana"), by member id. The business's name stays in the header.
   */
  senderNames?: Record<string, string>;
  /** Team inbox: whose "read" column means "Seen" (the customer's side, "a" or "b"). */
  seenSide?: "a" | "b";
  /** Hide the per-message Report link (team members who aren't one of the two members can't file it). */
  noReport?: boolean;
  /** What the empty chat says about who can read it (a business chat: the business's team too). */
  emptyText?: string;
  /** Team inbox quick replies: typing "/price" offers the saved text ({name} = the customer's first name). */
  quickReplies?: SavedReply[];
  /** Phase 6: "Translate" under the other side's messages. Business chats only, when the site has a Google key. */
  translate?: boolean;
  /** Launch switches (0073): false = no live connection (checks every 20 seconds). Default true. */
  live?: boolean;
  /** Launch switches (0073): pilot measuring is on for this member. */
  measure?: boolean;
  /** Which screen this is, for the pilot numbers. */
  measurePlace?: "chat" | "team";
}) {
  const { conversationId: conv, me, otherName } = props;
  const { t } = useChatT();
  const router = useRouter();
  const say = (code?: string | null) => (code && ERR_WORD[code] ? t(ERR_WORD[code]) : MSG_ERRORS[code ?? ""] ?? MSG_ERRORS.failed);
  const errText = (m?: string | null) => say(msgErrorCode(m));
  const comforts = props.comforts === true;
  const COLS = comforts ? LIVE_COLS_V3 : LIVE_COLS;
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
  const useLive = props.live !== false;
  const meter = useRef<ChatMeter | null>(null);
  useEffect(() => {
    if (!props.measure) return;
    const m = makeChatMeter(supabase, props.measurePlace ?? "chat", () => liveRef.current);
    meter.current = m;
    return () => { m.stop(); meter.current = null; };
  }, [props.measure, props.measurePlace, supabase]);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const lastTypingSent = useRef(0);
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const [reactions, setReactions] = useState<Reaction[]>(props.initialReactions ?? []);
  const [replyTo, setReplyTo] = useState<Item | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const textBeforeEdit = useRef("");
  // Richer chat (25 Dec 2026, like the top messengers): this chat's background (kept on this phone), how many new
  // messages came while scrolled up (shown on the ↓ button), and the heart that pops on a double tap.
  const [wall, setWall] = useWallpaper(conv);
  const [unseenBelow, setUnseenBelow] = useState(0);
  const [heartOn, setHeartOn] = useState<string | null>(null);

  // Call lines (Step 6). Read again when the call box says a call started or ended, and when the page comes back.
  const showCalls = props.calls !== undefined;
  const [calls, setCalls] = useState<CallLog[]>(props.calls ?? []);
  useEffect(() => {
    if (!showCalls || !supabase) return;
    const again = () => {
      void supabase.from("calls").select(CALL_LOG_COLS).eq("conversation_id", conv).order("started_at", { ascending: false }).limit(50)
        .then(({ data }) => { if (data) setCalls(data as unknown as CallLog[]); }, () => {});
    };
    const onVis = () => { if (document.visibilityState === "visible") again(); };
    window.addEventListener(CALLS_CHANGED_EVENT, again);
    document.addEventListener("visibilitychange", onVis);
    return () => { window.removeEventListener(CALLS_CHANGED_EVENT, again); document.removeEventListener("visibilitychange", onVis); };
  }, [showCalls, supabase, conv]);

  // The chat's top bar sticks just under the site's own top bar, whose height changes with the screen (one or two rows).
  // After the page is ready the empty-box Send gives way to the microphone, like other chat apps; before that (or with
  // no script) Send stays, so the form still works.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    const bar = document.querySelector<HTMLElement>("header[data-shell]");
    if (!bar) return;
    const set = () => document.documentElement.style.setProperty("--shell-top", `${bar.offsetHeight}px`);
    set();
    const watch = new ResizeObserver(set);
    watch.observe(bar);
    return () => watch.disconnect();
  }, []);

  // The half-written message is kept while this tab or app stays open (Phase 7 Step 12: never saved on the phone after
  // it closes, since the installable app must not keep private messages). Drafts from older versions are removed.
  useEffect(() => {
    clearOldDrafts();
    if (props.startText) return;
    try { const d = sessionStorage.getItem(draftKey(conv)); if (d) setText(d); } catch { /* private mode */ }
  }, [conv, props.startText]);
  useEffect(() => {
    try { if (text.trim()) sessionStorage.setItem(draftKey(conv), text); else sessionStorage.removeItem(draftKey(conv)); } catch { /* private mode */ }
  }, [conv, text]);

  // Open at the first unread message, or at the newest.
  useLayoutEffect(() => {
    // From a search result: open at that message when it is among the ones loaded.
    const hit = window.location.hash.startsWith("#m-") ? document.getElementById(window.location.hash.slice(1)) : null;
    if (hit) { hit.scrollIntoView({ block: "center" }); hit.classList.add("ring-2", "ring-flame"); return; }
    const first = document.getElementById("first-unread") ?? document.getElementById("latest");
    if (first?.id === "first-unread") first.scrollIntoView({ block: "center" });
    else toBottom(false);
  }, []);


  useEffect(() => {
    const on = () => { const away = !nearBottom(); setAwayFromBottom(away); if (!away) setUnseenBelow(0); };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);


  // Marks the chat read at most every 1.5 seconds. A message that arrives inside that window is marked by a second,
  // later call (owner, 23 Dec 2026: before, it was skipped, so a quick second message in a busy chat stayed "unread" in
  // the list and on the Messages icon while the chat was open). Every badge is told to count again once it is saved.
  const markRead = useRef(0);
  const markLater = useRef<number | undefined>(undefined);
  const readNow = useCallback(() => {
    if (!supabase || document.visibilityState !== "visible") return;
    const mark = () => {
      markRead.current = Date.now();
      void supabase.rpc("mark_conversation_read", { p_conversation: conv }).then(() => askRecount(), () => {});
    };
    const wait = 1500 - (Date.now() - markRead.current);
    window.clearTimeout(markLater.current);
    if (wait > 0) markLater.current = window.setTimeout(() => { if (document.visibilityState === "visible") mark(); }, wait + 50);
    else mark();
  }, [supabase, conv]);
  useEffect(() => () => window.clearTimeout(markLater.current), []);

  // Anything saved since the newest message on screen (after a reconnect, or when the phone wakes up).
  const catchUp = useCallback(async () => {
    if (!supabase) return;
    const sent = itemsRef.current.filter((m) => m.status === "sent");
    const newest = sent.length ? sent[sent.length - 1].created_at : null;
    let q = supabase.from("direct_messages").select(COLS).eq("conversation_id", conv).order("created_at", { ascending: true }).limit(200);
    if (newest) q = q.gt("created_at", newest);
    const [{ data }, { data: c }] = await Promise.all([q, supabase.from("conversations").select("member_a, a_read_at, b_read_at").eq("id", conv).maybeSingle()]);
    if (data?.length) {
      const wasNear = nearBottom();
      setItems((l) => merge(l, (data as unknown as LiveMessage[]).map((m) => ({ ...m, status: "sent" }))));
      if ((data as unknown as LiveMessage[]).some((m) => m.sender_id !== me)) readNow();
      if (wasNear) requestAnimationFrame(() => toBottom());
    }
    if (c) setSeenAt(props.seenSide ? (props.seenSide === "a" ? c.a_read_at : c.b_read_at) : c.member_a === me ? c.b_read_at : c.a_read_at);
  }, [supabase, conv, me, readNow, COLS, props.seenSide]);

  // Reactions are read again when the other member says they reacted (they are not sent over Realtime; see 0068).
  const loadReactions = useCallback(async () => {
    if (!supabase || !comforts) return;
    const { data } = await supabase.from("message_reactions").select("message_id, user_id, emoji").eq("conversation_id", conv).limit(1000);
    if (data) setReactions(data as Reaction[]);
  }, [supabase, conv, comforts]);

  // This chat is open: the app-wide alert stays quiet for it (ChatRoom plays its own sound).
  useEffect(() => {
    OPEN_CHAT.id = conv;
    return () => { if (OPEN_CHAT.id === conv) OPEN_CHAT.id = null; };
  }, [conv]);

  // Live updates.
  useEffect(() => {
    if (!supabase) return;
    if (!useLive) {
      // Phase 1 switched off: no live connection; check every 20 seconds while the screen is on, and on wake-up.
      const wake = () => { if (document.visibilityState === "visible") { void catchUp(); readNow(); } };
      const poll = window.setInterval(() => { if (document.visibilityState === "visible") void catchUp(); }, 20000);
      document.addEventListener("visibilitychange", wake);
      window.addEventListener("online", wake);
      return () => { window.clearInterval(poll); document.removeEventListener("visibilitychange", wake); window.removeEventListener("online", wake); };
    }
    let stop = false;
    const subscribe = async () => {
      const { data } = await supabase.auth.getSession();
      if (stop) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      const ch = supabase.channel(`conversation:${conv}`, { config: { private: true, broadcast: { self: false } } })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "direct_messages", filter: `conversation_id=eq.${conv}` }, (p) => {
          const m = p.new as LiveMessage;
          const wasNear = nearBottom();
          if (m.sender_id === me && m.client_id) meter.current?.echo(m.client_id);
          setItems((l) => merge(l, [{ ...m, status: "sent" }]));
          if (m.sender_id !== me) {
            setTyping(false); readNow();
            if (!itemsRef.current.some((x) => x.id === m.id)) { playChatSound("message"); if (!wasNear) setUnseenBelow((n) => n + 1); }
          }
          if (wasNear || m.sender_id === me) requestAnimationFrame(() => toBottom());
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "direct_messages", filter: `conversation_id=eq.${conv}` }, (p) => {
          const m = p.new as LiveMessage;
          // A moderator hid it, or the sender edited or removed it.
          setItems((l) => l.map((x) => (x.id === m.id ? { ...x, ...m, status: x.status } : x)));
          if (m.removed_at) { setReactions((r) => r.filter((x) => x.message_id !== m.id)); if (m.attachment_path) forgetChatFile(m.attachment_path); }
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations", filter: `id=eq.${conv}` }, (p) => {
          const c = p.new as { member_a: string; a_read_at: string | null; b_read_at: string | null };
          setSeenAt(props.seenSide ? (props.seenSide === "a" ? c.a_read_at : c.b_read_at) : c.member_a === me ? c.b_read_at : c.a_read_at);
        })
        .on("broadcast", { event: "reacted" }, () => { void loadReactions(); })
        .on("broadcast", { event: "typing" }, (p) => {
          if ((p.payload as { u?: string })?.u === me) return;
          setTyping(true);
          window.clearTimeout(typingTimer.current);
          typingTimer.current = window.setTimeout(() => setTyping(false), 5000);
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") { setLive(true); void catchUp(); void loadReactions(); }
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
  }, [supabase, conv, me, catchUp, readNow, loadReactions, props.seenSide, useLive]);

  const sendTyping = () => {
    const ch = channelRef.current;
    if (!ch || !live || Date.now() - lastTypingSent.current < 3000) return;
    lastTypingSent.current = Date.now();
    void ch.send({ type: "broadcast", event: "typing", payload: { u: me } });
  };

  const deliver = async (item: Item) => {
    // Pilot timing starts when Send (or Retry) is tapped; a file upload counts too, as the member waits for it.
    meter.current?.start(item.client_id!);
    let attachment: Attachment | null = item.attachment_path && item.attachment_kind
      ? { path: item.attachment_path, kind: item.attachment_kind, name: item.attachment_name ?? null, size: item.attachment_size ?? null, seconds: item.attachment_seconds ?? null } : null;
    // Upload the file first (once): a Retry after a failed send reuses the stored file.
    if (item.upload && !attachment && supabase) {
      const up = await uploadChatFile(supabase, conv, me, item.upload.blob, { name: item.upload.name ?? undefined, seconds: item.upload.seconds ?? undefined })
        .catch(() => ({ ok: false as const, code: "failed" }));
      if (!up.ok) {
        setItems((l) => l.map((x) => (x.client_id === item.client_id ? { ...x, status: "failed", error: say(up.code) } : x)));
        meter.current?.fail(item.client_id!, up.code);
        return;
      }
      attachment = up.attachment;
      setItems((l) => l.map((x) => (x.client_id === item.client_id ? { ...x, attachment_path: up.attachment.path, attachment_size: up.attachment.size } : x)));
    }
    const extra = comforts ? { replyTo: item.reply_to ?? null, attachment } : null;
    const res = await sendMessageLive(conv, item.body, item.client_id!, extra, comforts).catch(() => ({ ok: false as const, code: "failed" }));
    if (res.ok) { setItems((l) => merge(l, [{ ...res.message, status: "sent", localUrl: item.localUrl }])); playChatSound("sent"); }
    else { setItems((l) => l.map((x) => (x.client_id === item.client_id ? { ...x, status: "failed", error: say(res.code) } : x))); meter.current?.fail(item.client_id!, res.code); }
  };

  const sendItem = (body: string, file: Pending | null) => {
    const item: Item = {
      id: `local-${newId()}`, client_id: newId(), sender_id: me, body: body.slice(0, MESSAGE_MAX), created_at: new Date().toISOString(), hidden_at: null, status: "sending",
      reply_to: replyTo?.id ?? null,
      ...(file ? { upload: file, localUrl: file.localUrl, attachment_kind: file.kind, attachment_name: file.name, attachment_seconds: file.seconds, attachment_size: file.blob.size } : {}),
    };
    setItems((l) => [...l, item]);
    setReplyTo(null);
    requestAnimationFrame(() => { toBottom(); boxRef.current?.focus({ preventScroll: true }); });
    void deliver(item);
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (editing) { void saveEdit(); return; }
    const typed = text.trim();
    if (!typed && !pending) return;
    const file = pending;
    const body = typed || (file ? attachmentLabel(file.kind, file.name, file.seconds) : "");
    setText("");
    setPending(null);
    sendItem(body, file);
  };
  const retry = (item: Item) => {
    setItems((l) => l.map((x) => (x.client_id === item.client_id ? { ...x, status: "sending", error: undefined } : x)));
    void deliver(item);
  };

  // Pick a photo or PDF. Photos are made smaller first; the file waits above the write box until Send.
  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const kind = kindFor(f.type);
    if (!kind || kind === "voice") { setNotice(say("file_type")); return; }
    const blob = kind === "image" ? await shrinkPhoto(f) : f;
    if (blob.size > FILE_MAX) { setNotice(say("file_too_big")); return; }
    setNotice(null);
    if (pending) URL.revokeObjectURL(pending.localUrl);
    setPending({ blob, kind, name: kind === "pdf" ? f.name : null, seconds: null, localUrl: URL.createObjectURL(blob) });
    boxRef.current?.focus({ preventScroll: true });
  };
  const dropPending = () => { if (pending) URL.revokeObjectURL(pending.localUrl); setPending(null); };
  // A finished voice note goes at once, like other chat apps.
  const onVoice = (blob: Blob, seconds: number) => {
    setNotice(null);
    sendItem(attachmentLabel("voice", null, seconds), { blob, kind: "voice", name: null, seconds, localUrl: URL.createObjectURL(blob) });
  };

  const react = async (m: Item, emoji: string | null) => {
    setMenuFor(null);
    if (!supabase) return;
    const before = reactions;
    setReactions((r) => [...r.filter((x) => !(x.message_id === m.id && x.user_id === me)), ...(emoji ? [{ message_id: m.id, user_id: me, emoji }] : [])]);
    const { error } = await supabase.rpc("react_message", { p_message: m.id, p_emoji: emoji });
    if (error) { setReactions(before); setNotice(errText(error.message)); return; }
    const ch = channelRef.current;
    if (ch && liveRef.current) void ch.send({ type: "broadcast", event: "reacted", payload: { u: me } });
  };
  const startEdit = (m: Item) => {
    setMenuFor(null);
    setReplyTo(null);
    textBeforeEdit.current = text;
    setEditing(m);
    setText(m.body);
    requestAnimationFrame(() => boxRef.current?.focus());
  };
  const stopEdit = () => { setEditing(null); setText(textBeforeEdit.current); };
  const saveEdit = async () => {
    const m = editing;
    const body = text.trim();
    if (!m || !supabase || !body) return;
    if (body === m.body) { stopEdit(); return; }
    const { error } = await supabase.rpc("edit_message", { p_message: m.id, p_body: body });
    if (error) { setNotice(errText(error.message)); return; }
    setItems((l) => l.map((x) => (x.id === m.id ? { ...x, body, edited_at: new Date().toISOString() } : x)));
    setNotice(null);
    stopEdit();
  };
  const remove = async (m: Item) => {
    setMenuFor(null);
    if (!supabase) return;
    const { error } = await supabase.rpc("remove_message", { p_message: m.id });
    if (error) { setNotice(errText(error.message)); return; }
    setItems((l) => l.map((x) => (x.id === m.id ? { ...x, body: t("chat.removed"), removed_at: new Date().toISOString(), attachment_path: null, attachment_kind: null } : x)));
    setReactions((r) => r.filter((x) => x.message_id !== m.id));
    if (editing?.id === m.id) stopEdit();
  };
  const copy = (m: Item) => { setMenuFor(null); void navigator.clipboard?.writeText(m.body).then(() => setNotice(t("chat.copied")), () => undefined); };
  const startReply = (m: Item) => { setMenuFor(null); if (editing) stopEdit(); setReplyTo(m); requestAnimationFrame(() => boxRef.current?.focus()); };
  const jumpTo = (id: string) => {
    const el = document.getElementById(`m-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("ring-2", "ring-flame");
    window.setTimeout(() => el.classList.remove("ring-2", "ring-flame"), 1500);
  };

  // The emoji panel puts the emoji where the cursor is, and keeps the keyboard where it was.
  const addEmoji = (e: string) => {
    const box = boxRef.current;
    const at = insertAt(text, box?.selectionStart ?? text.length, box?.selectionEnd ?? text.length, e);
    setText(at.value);
    sendTyping();
    requestAnimationFrame(() => { if (!box) return; box.focus({ preventScroll: true }); box.setSelectionRange(at.cursor, at.cursor); });
  };
  // Double tap a message for a heart (Messenger, Instagram). A second double tap does not take it back: tap the chip.
  const heart = (m: Item) => {
    setHeartOn(m.id);
    window.setTimeout(() => setHeartOn((h) => (h === m.id ? null : h)), 750);
    const mineNow = reactions.find((r) => r.message_id === m.id && r.user_id === me)?.emoji;
    if (mineNow !== DOUBLE_TAP_EMOJI) void react(m, DOUBLE_TAP_EMOJI);
  };
  const callBack = () => window.dispatchEvent(new CustomEvent<StartCallDetail>(START_CALL_EVENT, { detail: { conversationId: conv } }));

  const loadOlder = async () => {
    if (!supabase || loadingOlder) return;
    const oldest = itemsRef.current.find((m) => m.status === "sent");
    if (!oldest) return;
    setLoadingOlder(true);
    const before = document.documentElement.scrollHeight;
    const { data } = await supabase.from("direct_messages").select(COLS)
      .eq("conversation_id", conv).lt("created_at", oldest.created_at).order("created_at", { ascending: false }).limit(PAGE);
    const rows = ((data ?? []) as unknown as LiveMessage[]).reverse();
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

  const team = props.team;
  const ours = (id: string) => id === me || Boolean(team?.[id]);
  const lastMineSent = [...items].reverse().find((m) => ours(m.sender_id) && m.status === "sent");
  const firstUnreadId = items.find((m) => m.status === "sent" && !ours(m.sender_id) && (!props.myReadAtBefore || m.created_at > props.myReadAtBefore))?.id ?? null;
  const byId = new Map(items.map((m) => [m.id, m]));
  const reactionsOf = (id: string) => reactions.filter((r) => r.message_id === id);
  const editOpen = (m: Item) => Date.now() - new Date(m.created_at).getTime() < EDIT_MINUTES * 60 * 1000;
  const quoteText = (q: Item | undefined) => (!q ? t("chat.earlier_message") : q.removed_at ? t("chat.removed") : q.hidden_at ? t("chat.hidden_short") : q.body);
  const micInstead = comforts && !editing && !pending && !text.trim();
  let prevDay = "";
  const sentItems = items.filter((m) => m.status === "sent");
  const oldestShown = hasOlder ? sentItems[0]?.created_at ?? null : null;
  const callLines = (list: CallLog[]) => list.filter((c) => !oldestShown || c.started_at > oldestShown).map((c) => {
    const line = callLineFor(c, me, otherName);
    return (
      <li key={`call-${c.id}`} data-call-line={line.tone} className="my-3 flex justify-center">
        {/* Like WhatsApp and Viber: a small card with the call, its time, and a Call back button that starts the call. */}
        <div className={`inline-flex min-h-12 max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl border px-3 py-1.5 text-sm font-semibold shadow-sm ${line.tone === "missed" ? "border-danger/30 bg-danger-soft text-danger" : "border-line bg-bg text-muted"}`}>
          <span aria-hidden className={`grid size-8 place-items-center rounded-full ${line.tone === "missed" ? "bg-danger text-white" : "bg-bg-soft"}`}>{line.icon}</span>
          <span className="text-left"><span className="block">{line.text}</span><span className="block text-xs font-normal">{timeOf(c.started_at)}</span></span>
          {line.callBack && props.callButton && (
            <button type="button" onClick={callBack} data-call-back
              className="inline-flex min-h-11 items-center gap-1 rounded-full bg-ok px-3 text-sm font-bold text-white">
              <span aria-hidden>📞</span>Call back
            </button>
          )}
        </div>
      </li>
    );
  });
  // Look and feel (24 Dec 2026, owner: "more like other messaging apps"): messages from the same person within a few
  // minutes sit close together as one group with tucked corners; time and ✓ / ✓✓ marks sit inside the bubble; the ⋯
  // button sits beside the bubble instead of on its own row, and a long press (or right click) opens the same menu.
  const joined = (a?: Item, b?: Item) => Boolean(a && b && a.sender_id === b.sender_id && a.status !== "failed" && b.status !== "failed"
    && dayKey(a.created_at) === dayKey(b.created_at) && Math.abs(new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) < GROUP_MS);

  return (
    <>
      <section aria-label={t("chat.conversation_with", { name: otherName })} data-wall={wall} className={`card chat-wall chat-wall-${wall} p-3 sm:px-4`}>
        {hasOlder && (
          <button type="button" onClick={loadOlder} disabled={loadingOlder} className="btn btn-outline mb-3 min-h-11 w-full text-sm">
            {loadingOlder ? t("chat.loading") : t("chat.load_older")}
          </button>
        )}
        {/* The safety reminder sits at the top of the chat, like the privacy note in other chat apps, so the write box stays small. */}
        <p className="mx-auto mb-3 max-w-md rounded-xl bg-warn-soft/60 px-3 py-2 text-center text-xs text-muted"><span aria-hidden>🛡️ </span>{t("chat.safety_line", { site: "FLAME PH" })}</p>
        {items.length === 0 && calls.length === 0 && <p data-wall-text className="p-2 text-center text-sm text-muted">{props.emptyText ?? t("chat.say_hello_private", { name: otherName })}</p>}
        <ol ref={listRef} id="chat-messages" className="flex flex-col" aria-live="polite" aria-relevant="additions">
          {items.map((m, i) => {
            const mine = m.sender_id === me;
            // Our side: my messages, and in the Team inbox my teammates' too (with their name on top).
            const side = ours(m.sender_id);
            const mate = team && !mine && side ? team[m.sender_id] : !side ? props.senderNames?.[m.sender_id] ?? null : null;
            const day = dayKey(m.created_at);
            const showDay = day !== prevDay;
            prevDay = day;
            const unreadLine = m.id === firstUnreadId && i > 0;
            const withPrev = !showDay && !unreadLine && joined(items[i - 1], m);
            const withNext = joined(m, items[i + 1]) && items[i + 1]?.id !== firstUnreadId;
            const gone = Boolean(m.hidden_at || m.removed_at);
            const hint = !side && !gone ? scamHint(m.body) : null;
            const seenThis = side && m.status === "sent" && Boolean(seenAt && seenAt >= m.created_at);
            const seen = side && m === lastMineSent && seenThis;
            const isLast = i === items.length - 1;
            const hasFile = !gone && m.attachment_kind && (m.attachment_path || m.localUrl);
            // A caption is shown only when it is more than the automatic "📷 Photo" text.
            const caption = hasFile && m.body === attachmentLabel(m.attachment_kind!, m.attachment_name, m.attachment_seconds) ? null : m.body;
            const quoted = m.reply_to ? byId.get(m.reply_to) : undefined;
            // Only 1 to 3 emoji: drawn big, without a bubble (Messenger, WhatsApp, Telegram).
            const big = !gone && caption !== null && !m.reply_to ? bigEmojiCount(caption) : 0;
            const myReaction = reactions.find((r) => r.message_id === m.id && r.user_id === me)?.emoji;
            const canMenu = comforts && m.status === "sent" && !gone;
            const menuButton = canMenu && props.canSend;
            const reportHref = `/report?${new URLSearchParams({ type: "message", id: m.id, back: props.backPath })}`;
            const onDark = mine && !gone;
            // Corners: a group of bubbles reads as one block, the way other chat apps draw it.
            const corners = side ? `${withPrev ? "rounded-tr-md" : ""} ${withNext ? "rounded-br-md" : ""}` : `${withPrev ? "rounded-tl-md" : ""} ${withNext ? "rounded-bl-md" : ""}`;
            const stamp = (
              <>
                {m.edited_at && !gone && <span>{t("chat.edited")}</span>}
                {m.status === "sent" && <time dateTime={m.created_at}>{timeOf(m.created_at)}</time>}
                {mine && m.status === "sending" && <span>{m.upload && !m.attachment_path ? t("chat.uploading") : t("chat.sending")}</span>}
                {side && m.status === "sent" && (seenThis
                  ? <span role="img" aria-label={t("chat.seen")} className={`font-bold tracking-[-0.2em] ${onDark ? "text-sky-300" : "text-primary"}`}>✓✓</span>
                  : <span role="img" aria-label={t("chat.sent")} className="font-bold">✓</span>)}
              </>
            );
            const stampClass = `inline-flex items-center gap-1 whitespace-nowrap text-[11px] leading-none ${onDark ? "text-primary-fg/75" : "text-muted"}`;
            const prevAt = i > 0 ? items[i - 1].created_at : null;
            const before = showCalls && m.status === "sent" ? callsBetween(calls, prevAt, m.created_at) : [];
            return (
              <Fragment key={m.client_id ?? m.id}>
              {callLines(before)}
              <li id={isLast ? "latest" : m.id === firstUnreadId ? "first-unread" : undefined}
                className={`scroll-mt-24 scroll-mb-40 ${i === 0 || showDay || unreadLine ? "" : withPrev ? "mt-0.5" : "mt-3"}`}>
                {showDay && <p className={`${i === 0 ? "mb-3" : "my-3"} text-center text-xs font-semibold text-muted`}><span data-wall-chip className="rounded-full bg-bg-soft px-3 py-1 shadow-sm">{dayLabel(m.created_at, t)}</span></p>}
                {unreadLine && <p className="my-3 flex items-center gap-2 text-xs font-bold text-flame"><span className="h-px flex-1 bg-flame/40" />{t("chat.new_messages")}<span className="h-px flex-1 bg-flame/40" /></p>}
                <SwipeRow onReply={canMenu && props.canSend ? () => startReply(m) : undefined} onDoubleTap={canMenu && props.canSend ? () => heart(m) : undefined}>
                <div className={`group flex items-center gap-1 ${side ? "flex-row-reverse" : ""}`}>
                  <div id={`m-${m.id}`} className={`relative min-w-0 max-w-[80%] rounded-2xl transition-shadow sm:max-w-[70%] ${side ? "text-right" : ""}`}
                    onContextMenu={menuButton ? (e) => { e.preventDefault(); setMenuFor(m.id); } : undefined}>
                    {mate && !withPrev && <p className={`mb-0.5 px-1 text-xs font-bold text-primary ${side ? "" : "text-left"}`}>{mate}</p>}
                    {m.reply_to && !gone && (
                      <div className="mb-1"><ReplyQuote who={quoted ? (quoted.sender_id === me ? t("chat.you") : team?.[quoted.sender_id] ?? props.senderNames?.[quoted.sender_id] ?? otherName) : t("chat.reply_label")} text={quoteText(quoted)} onJump={quoted ? () => jumpTo(quoted.id) : undefined} /></div>
                    )}
                    {hasFile && (
                      <div className={`mb-0.5 inline-block ${m.status === "failed" ? "opacity-70" : ""}`}>
                        <AttachmentView supabase={supabase} path={m.attachment_path} localUrl={m.localUrl} kind={m.attachment_kind!}
                          name={m.attachment_name} size={m.attachment_size} seconds={m.attachment_seconds} mine={mine} />
                        {caption === null && <span className={`mt-0.5 flex ${side ? "justify-end" : ""} ${stampClass.replace("text-primary-fg/75", "text-muted")} px-1`}>{stamp}</span>}
                      </div>
                    )}
                    {heartOn === m.id && <span aria-hidden className={`chat-heart-pop pointer-events-none absolute top-1/2 z-20 -mt-6 text-5xl drop-shadow ${side ? "left-0" : "right-0"}`}>{DOUBLE_TAP_EMOJI}</span>}
                    {caption !== null && big > 0 && (
                      <p data-big-emoji={big} className={`chat-big-emoji px-1 leading-none ${big === 1 ? "text-6xl" : big === 2 ? "text-5xl" : "text-4xl"} ${m.status === "failed" ? "opacity-70" : ""}`}>
                        <span className="sr-only">{mine ? t("chat.you") : mate ?? otherName}: </span>{m.body}
                        <span data-wall-text className={`mt-1 flex ${side ? "justify-end" : ""} ${stampClass.replace("text-primary-fg/75", "text-muted")}`}>{stamp}</span>
                      </p>
                    )}
                    {caption !== null && big === 0 && (
                      <p data-bubble={side ? "ours" : "theirs"} className={`relative whitespace-pre-wrap break-words rounded-2xl ${corners} px-3 py-2 text-left text-[15px] leading-snug ${gone ? "bg-bg-soft italic text-muted" : mine ? `bg-primary text-primary-fg ${m.status === "failed" ? "opacity-70" : ""}` : mate ? "bg-primary-soft" : "bg-bg-soft"}`}>
                        <span className="sr-only">{mine ? t("chat.you") : mate ?? otherName}: </span>
                        {m.hidden_at ? t("chat.hidden_by_mod") : m.removed_at ? t("chat.removed") : <MessageText text={m.body} onDark={onDark} />}
                        {/* The time and marks sit in the bubble's bottom corner; the hidden copy keeps room for them at the end of the text. */}
                        <span aria-hidden className={`invisible ml-2 ${stampClass}`}>{stamp}</span>
                        <span className={`absolute bottom-1.5 right-2.5 ${stampClass}`}>{stamp}</span>
                      </p>
                    )}
                    {!gone && <ReactionChips list={reactionsOf(m.id)} me={me} onTap={(e) => (comforts && e === myReaction ? void react(m, null) : comforts ? void react(m, e) : undefined)} />}
                    {props.translate && !side && !gone && caption && m.status === "sent" && <TranslateButton messageId={m.id} />}
                    {hint && <p role="note" className="mt-1 rounded-xl border border-warn/40 bg-warn-soft px-3 py-2 text-left text-xs font-semibold">⚠️ {hint === "payment" ? t("chat.scam_pay_site", { site: "FLAME PH" }) : hint === "secret" ? t("chat.scam_secret_site", { site: "FLAME PH" }) : SCAM_TEXT[hint]}</p>}
                    {seen && <p data-wall-text className="mt-0.5 px-1 text-xs font-semibold text-muted">{t("chat.seen")}</p>}
                    {mine && m.status === "failed" && (
                      <p className="mt-0.5 flex flex-wrap items-center justify-end gap-x-2 text-xs text-danger">
                        <span role="alert">{m.error ?? MSG_ERRORS.failed}</span>
                        <button type="button" onClick={() => retry(m)} className="inline-flex min-h-11 items-center font-bold underline">{t("chat.retry")}</button>
                      </p>
                    )}
                    {/* Without the ⋯ menu (blocked chat, or before 0068), Report stays a plain link under the message. */}
                    {!side && !props.noReport && !gone && m.status === "sent" && !menuButton && (
                      <p className="text-xs text-muted"><Link href={reportHref} className="inline-flex min-h-11 items-center px-1 underline" aria-label={t("chat.report_msg", { name: otherName })}>{t("chat.report")}</Link></p>
                    )}
                    {menuFor === m.id && (
                      <MessageMenu mine={mine} canEdit={mine && editOpen(m) && !hasFile} canRemove={mine} myReaction={myReaction}
                        onReact={(e) => void react(m, e)} onReply={() => startReply(m)} onCopy={() => copy(m)}
                        onEdit={() => startEdit(m)} onRemove={() => void remove(m)} onClose={() => setMenuFor(null)}
                        extra={!side && !props.noReport ? [{ label: t("chat.report"), icon: "🚩", onClick: () => { setMenuFor(null); router.push(reportHref); } }] : undefined} />
                    )}
                  </div>
                  {menuButton && (
                    <button type="button" onClick={() => setMenuFor(menuFor === m.id ? null : m.id)} aria-haspopup="menu" aria-expanded={menuFor === m.id}
                      aria-label={mine ? t("chat.options_mine") : t("chat.options_theirs", { name: otherName })}
                      className="grid size-11 shrink-0 place-items-center rounded-full text-lg font-bold text-muted transition-opacity hover:bg-bg-soft focus-visible:opacity-100 aria-expanded:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100">⋯</button>
                  )}
                </div>
                </SwipeRow>
              </li>
              </Fragment>
            );
          })}
          {showCalls && callLines(callsBetween(calls, items.length ? items[items.length - 1].created_at : null, null))}
          {/* "is typing": three moving dots in a bubble on their side, like other chat apps. The words are read aloud. */}
          {typing && (
            <li className="mt-3 flex" aria-hidden>
              <span className="chat-typing inline-flex items-center gap-1 rounded-2xl rounded-bl-md bg-bg-soft px-4 py-3"><span /><span /><span /></span>
            </li>
          )}
        </ol>
        <p className="sr-only" aria-live="polite">{typing ? t("chat.typing", { name: otherName }) : ""}</p>
      </section>

      {awayFromBottom && (
        <button type="button" onClick={() => { toBottom(); setUnseenBelow(0); }} aria-label={unseenBelow ? `${t("chat.jump_newest")} (${unseenBelow} new)` : t("chat.jump_newest")}
          className="fixed bottom-[calc(var(--bottom-bar)+6.5rem)] right-4 z-30 grid size-12 place-items-center rounded-full border border-line bg-bg text-xl text-primary shadow-lg">
          ↓{unseenBelow > 0 && <span data-unseen-below className="absolute -right-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full bg-flame px-1.5 text-xs font-bold text-white">{unseenBelow > 99 ? "99+" : unseenBelow}</span>}
        </button>
      )}

      {props.canSend && (
        <form id="write" action={sendMessage} onSubmit={submit} data-chat-composer
          className="card sticky bottom-[var(--bottom-bar)] z-20 scroll-mt-24 space-y-2 p-2 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] sm:p-3"
          aria-describedby={props.serverError ? "send-error" : undefined}>
          <input type="hidden" name="conversation_id" value={conv} />
          <label htmlFor="body" className="sr-only">{editing ? t("chat.editing") : t("chat.your_message")}</label>
          {props.orderNote && <p className="rounded-xl bg-bg-soft p-3 text-xs text-muted">{props.orderNote}</p>}
          {props.serverError && <p id="send-error" role="alert" className="rounded-xl bg-danger-soft p-3 text-sm font-semibold text-danger">{props.serverError}</p>}
          {notice && <p role="status" className="flex items-center justify-between gap-2 rounded-xl bg-bg-soft px-3 text-sm font-semibold">{notice}<button type="button" onClick={() => setNotice(null)} aria-label={t("chat.close")} className="grid min-h-11 min-w-11 place-items-center">✕</button></p>}
          {replyTo && <ReplyQuote who={replyTo.sender_id === me ? t("chat.replying_self") : t("chat.replying_to", { name: otherName })} text={quoteText(replyTo)} onClose={() => setReplyTo(null)} />}
          {editing && <ReplyQuote who={t("chat.editing")} text={editing.body} onClose={stopEdit} />}
          {!editing && props.quickReplies && matchShortcut(text, props.quickReplies).length > 0 && (
            <ul aria-label={t("chat.quick_replies")} className="space-y-1">
              {matchShortcut(text, props.quickReplies).map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => { setText(fillReply(r.body, otherName)); boxRef.current?.focus(); }}
                    className="flex min-h-12 w-full items-center gap-2 rounded-xl border border-line bg-bg px-3 text-left text-sm hover:border-primary">
                    <span className="shrink-0 font-mono font-bold text-primary">{r.shortcut}</span>
                    <span className="min-w-0 flex-1 truncate text-muted">{r.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {pending && (
            <div className="flex items-center gap-3 rounded-xl bg-bg-soft p-2">
              {pending.kind === "image"
                // eslint-disable-next-line @next/next/no-img-element -- a local preview of the picked photo
                ? <img src={pending.localUrl} alt={t("chat.photo")} className="size-16 rounded-lg object-cover" />
                : <span aria-hidden className="grid size-16 place-items-center rounded-lg bg-bg text-3xl">📄</span>}
              <span className="min-w-0 flex-1 text-sm"><span className="block truncate font-semibold">{pending.kind === "image" ? t("chat.photo") : pending.name}</span><span className="text-muted">{t("chat.add_or_send")}</span></span>
              <button type="button" onClick={dropPending} aria-label={t("chat.file_drop")} className="grid min-h-11 min-w-11 place-items-center text-lg">✕</button>
            </div>
          )}
          {/* One row, like other chat apps: ＋ (photo or PDF), the message box, then the microphone or the paper-plane Send. */}
          <div className="relative flex items-end gap-2">
            {comforts && !editing && !recording && (
              <>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" className="sr-only" tabIndex={-1} aria-hidden onChange={onPick} />
                <button type="button" onClick={() => fileRef.current?.click()} aria-label={t("chat.attach")}
                  className="grid size-12 shrink-0 place-items-center rounded-full text-primary hover:bg-bg-soft">
                  <svg aria-hidden viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round"><circle cx="12" cy="12" r="9.5" /><path d="M12 7.5v9M7.5 12h9" /></svg>
                </button>
              </>
            )}
            {!recording && ready && <EmojiButton onPick={addEmoji} />}
            <textarea ref={boxRef} hidden={recording} id="body" name="body" rows={props.startText ? 6 : 1} required={!pending} maxLength={MESSAGE_MAX}
              value={text} onChange={(e) => { setText(e.target.value); sendTyping(); }} onKeyDown={onKey}
              placeholder={editing ? t("chat.edit_placeholder") : pending ? t("chat.add_optional") : props.quickReplies?.some((r) => r.shortcut) ? t("chat.quick_hint") : t("chat.placeholder")} enterKeyHint="enter"
              aria-label={editing ? t("chat.editing") : t("chat.write_to", { name: otherName })}
              className="input max-h-40 min-h-12 w-full min-w-0 flex-1 resize-none rounded-3xl px-3.5 py-3 text-[16px] leading-snug [field-sizing:content]" />
            {micInstead && <VoiceRecorder onDone={onVoice} onRecording={setRecording} onError={(c) => setNotice(say(c))} />}
            {!recording && !(micInstead && ready) && (editing
              ? <button type="submit" disabled={!text.trim()} aria-label={t("chat.save_edit")}
                  className="btn btn-primary grid min-h-12 min-w-12 shrink-0 place-items-center rounded-full px-4 font-bold disabled:opacity-50">{t("chat.save")}</button>
              : <button type="submit" disabled={!text.trim() && !pending} aria-label={t("chat.send")} title={t("chat.send")}
                  className="btn btn-primary grid size-12 shrink-0 place-items-center rounded-full p-0 disabled:opacity-40">
                  <svg aria-hidden viewBox="0 0 24 24" className="ml-0.5 size-6" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6l-.01 6.53L15 12 3.39 13.87z" /></svg>
                </button>)}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="flex flex-wrap items-center gap-2">
              <ChatSoundToggle className="shrink-0" />
              {ready && <WallpaperPicker value={wall} onPick={setWall} />}
            </span>
            {props.callButton && <span className="shrink-0">{props.callButton}</span>}
          </div>
        </form>
      )}
    </>
  );
}
