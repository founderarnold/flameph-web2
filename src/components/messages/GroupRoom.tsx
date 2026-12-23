"use client";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { groupAction, sendGroupMessage } from "@/app/account/group-chat-actions";
import { MessageMenu, ReactionChips, ReplyQuote, type Reaction } from "@/components/messages/ChatExtras";
import { ChatSoundToggle, OPEN_CHAT } from "@/components/messages/ChatSounds";
import { playChatSound } from "@/lib/chat-sound";
import { makeChatMeter, type ChatMeter } from "@/lib/chat-metrics";
import { EDIT_MINUTES } from "@/lib/chat-media";
import { MESSAGE_MAX } from "@/lib/messages";
import { SCAM_TEXT, scamHint } from "@/lib/scam-check";
import {
  GROUP_COLS, GROUP_ERRORS, insertMention, isAdminRole, mentionParts, mentionQuery, mentionsIn,
  type GroupKind, type GroupMessage, type GroupRole, type NotifyMode,
} from "@/lib/group-chats";

// The live group screen (FLAME PH Chat, Phase 4, 0070). Same feel as a one-to-one chat (ChatRoom):
// - new messages, edits, removals and hides arrive the moment they are saved (Supabase Realtime, which checks row level
//   security for every message: someone who leaves, is removed or blocked stops receiving at once);
// - an admin who removes someone also says so on the group's private channel, so the removed person's open screen
//   clears and says why, instead of quietly going silent;
// - Send shows the bubble at once, then "Sent"; a failed send shows Retry; a client id stops double sends;
// - @mentions: type "@" and pick a member; they get an alert (unless they turned the group off);
// - channels: only admins write; everyone reads and reacts.
// Buttons are at least 48px tall, the write box uses 16px text (no zoom on iPhone) and stays above the keyboard.

type Status = "sending" | "sent" | "failed";
type Item = GroupMessage & { status: Status; error?: string };
const PAGE = 50;
const TZ = "Asia/Manila";
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-PH", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
function dayLabel(iso: string) {
  const k = dayKey(iso);
  if (k === dayKey(new Date().toISOString())) return "Today";
  if (k === dayKey(new Date(Date.now() - 864e5).toISOString())) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-PH", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", year: "numeric" });
}
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
  : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16)));
const errText = (code?: string | null) => GROUP_ERRORS[code ?? "failed"] ?? GROUP_ERRORS.failed;

function merge(list: Item[], incoming: Item[]): Item[] {
  const out = [...list];
  for (const m of incoming) {
    const i = out.findIndex((x) => x.id === m.id || (m.client_id && x.client_id === m.client_id && x.sender_id === m.sender_id));
    if (i >= 0) out[i] = { ...out[i], ...m, status: "sent", error: undefined };
    else out.push(m);
  }
  return out.sort((a, b) => (a.status === "sent" ? 0 : 1) - (b.status === "sent" ? 0 : 1) || a.created_at.localeCompare(b.created_at));
}

// "The bottom" is the newest message just above the write box (not the page footer), as in ChatRoom.
function writeBoxTop() {
  const f = document.querySelector<HTMLElement>("[data-chat-composer]");
  if (!f) return window.innerHeight;
  const pinned = window.innerHeight - (parseFloat(getComputedStyle(f).bottom) || 0) - f.offsetHeight;
  return Math.min(pinned, f.getBoundingClientRect().top);
}
function newestGap() {
  const list = document.getElementById("chat-messages");
  return list ? list.getBoundingClientRect().bottom - (writeBoxTop() - 12) : 0;
}
const nearBottom = () => newestGap() <= 160;
function toBottom(smooth = true) {
  const gap = newestGap();
  if (Math.abs(gap) > 2) window.scrollTo({ top: Math.max(0, window.scrollY + gap), behavior: smooth ? "smooth" : "auto" });
}

export function GroupRoom(props: {
  groupId: string; me: string; myName: string; kind: GroupKind; role: GroupRole | null; groupName: string;
  initial: GroupMessage[]; hasOlder: boolean; myReadAtBefore: string | null; notify: NotifyMode;
  names: Record<string, string>; initialReactions: Reaction[]; backPath: string;
  /** Launch switches (0073): false = no live connection (checks every 20 seconds); measure = pilot timing on. */
  live?: boolean; measure?: boolean;
}) {
  const { groupId: gid, me, kind } = props;
  const admin = isAdminRole(props.role);
  const canWrite = Boolean(props.role) && (kind !== "channel" || admin);
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<Item[]>(() => props.initial.map((m) => ({ ...m, status: "sent" as const })));
  const [hasOlder, setHasOlder] = useState(props.hasOlder);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [names, setNames] = useState<Record<string, string>>(props.names);
  const [reactions, setReactions] = useState<Reaction[]>(props.initialReactions);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([]);
  const [query, setQuery] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<Item | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const [gone, setGone] = useState(false); // removed, blocked or left on another device
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const [live, setLive] = useState(false);
  const liveRef = useRef(false);
  liveRef.current = live;
  const useLive = props.live !== false;
  const meter = useRef<ChatMeter | null>(null);
  useEffect(() => {
    if (!props.measure) return;
    const m = makeChatMeter(supabase, "group", () => liveRef.current);
    meter.current = m;
    return () => { m.stop(); meter.current = null; };
  }, [props.measure, supabase]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const lastTypingSent = useRef(0);
  const textBeforeEdit = useRef("");
  const markRead = useRef(0);

  useLayoutEffect(() => {
    const hit = window.location.hash.startsWith("#m-") ? document.getElementById(window.location.hash.slice(1)) : null;
    if (hit) { hit.scrollIntoView({ block: "center" }); hit.classList.add("ring-2", "ring-flame"); return; }
    const first = document.getElementById("first-unread");
    if (first) first.scrollIntoView({ block: "center" });
    else toBottom(false);
  }, []);
  useEffect(() => {
    const on = () => setAwayFromBottom(!nearBottom());
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    OPEN_CHAT.id = gid;
    return () => { if (OPEN_CHAT.id === gid) OPEN_CHAT.id = null; };
  }, [gid]);

  const readNow = useCallback(() => {
    if (document.visibilityState !== "visible" || Date.now() - markRead.current < 3000) return;
    markRead.current = Date.now();
    void groupAction("read", gid);
  }, [gid]);

  // Am I still allowed in? Asked when the live channel fails or a send says "not found".
  const checkStillIn = useCallback(async () => {
    if (!supabase) return true;
    const { data, error } = await supabase.rpc("my_group_role", { p_group: gid });
    if (!error && !data) { setGone(true); setItems([]); setReactions([]); return false; }
    return true;
  }, [supabase, gid]);

  const learnNames = useCallback(async (ids: string[]) => {
    const unknown = ids.filter((id) => id && !names[id]);
    if (!unknown.length || !supabase || kind === "channel") return;
    const { data } = await supabase.rpc("group_chat_members", { p_group: gid });
    if (data) setNames((n) => ({ ...n, ...Object.fromEntries((data as { user_id: string; full_name: string }[]).map((r) => [r.user_id, r.full_name])) }));
  }, [names, supabase, gid, kind]);

  const catchUp = useCallback(async () => {
    if (!supabase) return;
    const sent = itemsRef.current.filter((m) => m.status === "sent");
    const newest = sent.length ? sent[sent.length - 1].created_at : null;
    let q = supabase.from("group_messages").select(GROUP_COLS).eq("group_id", gid).order("created_at", { ascending: true }).limit(200);
    if (newest) q = q.gt("created_at", newest);
    const { data, error } = await q;
    if (error) return;
    const rows = (data ?? []) as unknown as GroupMessage[];
    if (rows.length) {
      const wasNear = nearBottom();
      setItems((l) => merge(l, rows.map((m) => ({ ...m, status: "sent" }))));
      void learnNames(rows.map((m) => m.sender_id));
      if (rows.some((m) => m.sender_id !== me)) readNow();
      if (wasNear) requestAnimationFrame(() => toBottom());
    } else if (!sent.length) void checkStillIn();
  }, [supabase, gid, me, readNow, learnNames, checkStillIn]);

  const loadReactions = useCallback(async () => {
    if (!supabase) return;
    const ids = itemsRef.current.filter((m) => m.status === "sent").map((m) => m.id).slice(-200);
    if (!ids.length) return;
    const { data } = await supabase.from("group_message_reactions").select("message_id, user_id, emoji").in("message_id", ids).limit(2000);
    if (data) setReactions(data as Reaction[]);
  }, [supabase]);

  useEffect(() => {
    if (!supabase || gone) return;
    if (!useLive) {
      // Phase 1 switched off (0073): no live connection; check every 20 seconds while the screen is on, and on wake-up.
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
      const ch = supabase.channel(`group:${gid}`, { config: { private: true, broadcast: { self: false } } })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "group_messages", filter: `group_id=eq.${gid}` }, (p) => {
          const m = p.new as GroupMessage;
          const wasNear = nearBottom();
          const isNew = !itemsRef.current.some((x) => x.id === m.id || (x.client_id && x.client_id === m.client_id));
          if (m.sender_id === me && m.client_id) meter.current?.echo(m.client_id);
          setItems((l) => merge(l, [{ ...m, status: "sent" }]));
          void learnNames([m.sender_id]);
          if (m.sender_id !== me) {
            setTyping(null);
            readNow();
            const forMe = m.mentions?.includes(me);
            if (isNew && (props.notify === "all" || (props.notify === "mentions" && forMe))) playChatSound("message");
          }
          if (wasNear || m.sender_id === me) requestAnimationFrame(() => toBottom());
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "group_messages", filter: `group_id=eq.${gid}` }, (p) => {
          const m = p.new as GroupMessage;
          setItems((l) => l.map((x) => (x.id === m.id ? { ...x, ...m, status: x.status } : x)));
          if (m.removed_at || m.hidden_at) setReactions((r) => r.filter((x) => x.message_id !== m.id));
        })
        .on("broadcast", { event: "reacted" }, () => { void loadReactions(); })
        .on("broadcast", { event: "removed" }, (p) => {
          if ((p.payload as { u?: string })?.u === me) void checkStillIn();
        })
        .on("broadcast", { event: "typing" }, (p) => {
          const pl = p.payload as { u?: string; n?: string };
          if (!pl?.u || pl.u === me) return;
          setTyping(names[pl.u] ?? pl.n ?? "Someone");
          window.clearTimeout(typingTimer.current);
          typingTimer.current = window.setTimeout(() => setTyping(null), 5000);
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") { setLive(true); void catchUp(); void loadReactions(); }
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") { setLive(false); if (status === "CHANNEL_ERROR") void checkStillIn(); }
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
    // names is read inside the typing handler only for display; re-subscribing on every name change is not wanted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, gid, me, gone, catchUp, readNow, loadReactions, checkStillIn, learnNames, props.notify, useLive]);

  const broadcast = (event: string, payload: Record<string, unknown>) => {
    const ch = channelRef.current;
    if (ch && liveRef.current) void ch.send({ type: "broadcast", event, payload });
  };
  const sendTyping = () => {
    if (Date.now() - lastTypingSent.current < 3000) return;
    lastTypingSent.current = Date.now();
    broadcast("typing", { u: me, n: props.myName });
  };

  const deliver = async (item: Item) => {
    meter.current?.start(item.client_id!);
    const res = await sendGroupMessage(gid, item.body, item.client_id!, item.reply_to, item.mentions).catch(() => ({ ok: false as const, code: "failed" }));
    if (res.ok) { setItems((l) => merge(l, [{ ...res.message, status: "sent" }])); playChatSound("sent"); return; }
    if (res.code === "not_found") void checkStillIn();
    setItems((l) => l.map((x) => (x.client_id === item.client_id ? { ...x, status: "failed", error: errText(res.code) } : x)));
    meter.current?.fail(item.client_id!, res.code);
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (editing) { void saveEdit(); return; }
    const body = text.trim().slice(0, MESSAGE_MAX);
    if (!body) return;
    const item: Item = {
      id: `local-${newId()}`, group_id: gid, client_id: newId(), sender_id: me, body, reply_to: replyTo?.id ?? null,
      mentions: kind === "channel" ? [] : mentionsIn(body, picked, me), created_at: new Date().toISOString(),
      edited_at: null, removed_at: null, hidden_at: null, status: "sending",
    };
    setItems((l) => [...l, item]);
    setText(""); setPicked([]); setQuery(null); setReplyTo(null);
    requestAnimationFrame(() => { toBottom(); boxRef.current?.focus({ preventScroll: true }); });
    void deliver(item);
  };
  const retry = (item: Item) => {
    setItems((l) => l.map((x) => (x.client_id === item.client_id ? { ...x, status: "sending", error: undefined } : x)));
    void deliver(item);
  };

  const onType = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    if (kind !== "channel") setQuery(mentionQuery(e.target.value, e.target.selectionStart ?? e.target.value.length));
    sendTyping();
  };
  const pick = (id: string, name: string) => {
    const box = boxRef.current;
    const at = insertMention(text, box?.selectionStart ?? text.length, name);
    setText(at.text);
    setPicked((p) => (p.some((x) => x.id === id) ? p : [...p, { id, name }]));
    setQuery(null);
    requestAnimationFrame(() => { box?.focus(); box?.setSelectionRange(at.cursor, at.cursor); });
  };
  const suggestions = query === null ? [] : Object.entries(names)
    .filter(([id, n]) => id !== me && n.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => a[1].localeCompare(b[1])).slice(0, 6);

  const react = async (m: Item, emoji: string | null) => {
    setMenuFor(null);
    const before = reactions;
    setReactions((r) => [...r.filter((x) => !(x.message_id === m.id && x.user_id === me)), ...(emoji ? [{ message_id: m.id, user_id: me, emoji }] : [])]);
    const err = await groupAction("react", m.id, emoji);
    if (err) { setReactions(before); setNotice(errText(err)); return; }
    broadcast("reacted", { u: me });
  };
  const startEdit = (m: Item) => { setMenuFor(null); setReplyTo(null); textBeforeEdit.current = text; setEditing(m); setText(m.body); requestAnimationFrame(() => boxRef.current?.focus()); };
  const stopEdit = () => { setEditing(null); setText(textBeforeEdit.current); };
  const saveEdit = async () => {
    const m = editing;
    const body = text.trim();
    if (!m || !body) return;
    if (body === m.body) { stopEdit(); return; }
    const err = await groupAction("edit", m.id, body);
    if (err) { setNotice(errText(err)); return; }
    setItems((l) => l.map((x) => (x.id === m.id ? { ...x, body, edited_at: new Date().toISOString() } : x)));
    setNotice(null);
    stopEdit();
  };
  const remove = async (m: Item) => {
    setMenuFor(null);
    const err = await groupAction("remove", m.id);
    if (err) { setNotice(errText(err)); return; }
    setItems((l) => l.map((x) => (x.id === m.id ? { ...x, body: "(removed)", removed_at: new Date().toISOString() } : x)));
    if (editing?.id === m.id) stopEdit();
  };
  const hide = async (m: Item, on: boolean) => {
    setMenuFor(null);
    const err = await groupAction(on ? "hide" : "unhide", m.id);
    if (err) { setNotice(errText(err)); return; }
    setItems((l) => l.map((x) => (x.id === m.id ? { ...x, hidden_at: on ? new Date().toISOString() : null } : x)));
    setNotice(on ? "Hidden for everyone in this group. It's noted in the moderation log." : "Shown again.");
  };
  const copy = (m: Item) => { setMenuFor(null); void navigator.clipboard?.writeText(m.body).then(() => setNotice("Copied."), () => undefined); };
  const jumpTo = (id: string) => {
    const el = document.getElementById(`m-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("ring-2", "ring-flame");
    window.setTimeout(() => el.classList.remove("ring-2", "ring-flame"), 1500);
  };

  const loadOlder = async () => {
    if (!supabase || loadingOlder) return;
    const oldest = itemsRef.current.find((m) => m.status === "sent");
    if (!oldest) return;
    setLoadingOlder(true);
    const before = document.documentElement.scrollHeight;
    const { data } = await supabase.from("group_messages").select(GROUP_COLS).eq("group_id", gid).lt("created_at", oldest.created_at)
      .order("created_at", { ascending: false }).limit(PAGE);
    const rows = ((data ?? []) as unknown as GroupMessage[]).reverse();
    setItems((l) => merge(l, rows.map((m) => ({ ...m, status: "sent" }))));
    void learnNames(rows.map((m) => m.sender_id));
    setHasOlder(rows.length === PAGE);
    setLoadingOlder(false);
    requestAnimationFrame(() => window.scrollBy({ top: document.documentElement.scrollHeight - before }));
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape" && query !== null) { setQuery(null); return; }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
      if (suggestions.length) { e.preventDefault(); pick(suggestions[0][0], suggestions[0][1]); return; }
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
    }
  };

  if (gone) {
    return (
      <section role="alert" className="card space-y-2 p-4">
        <h2 className="font-bold">You&apos;re no longer in this group</h2>
        <p className="text-sm text-muted">An admin removed you, you left on another device, or one of you blocked the other. New messages from this group no longer reach you.</p>
        <Link href="/messages?v=groups" className="btn btn-primary min-h-12 w-full">Back to your groups</Link>
      </section>
    );
  }

  const nameOf = (id: string) => (id === me ? "You" : names[id] ?? "Member");
  const allNames = Object.values(names);
  const firstUnreadId = items.find((m) => m.status === "sent" && m.sender_id !== me && (!props.myReadAtBefore || m.created_at > props.myReadAtBefore))?.id ?? null;
  const byId = new Map(items.map((m) => [m.id, m]));
  const editOpen = (m: Item) => Date.now() - new Date(m.created_at).getTime() < EDIT_MINUTES * 60 * 1000;
  const quoteText = (q: Item | undefined) => (!q ? "Earlier message" : q.removed_at ? "Message removed" : q.hidden_at ? "Hidden" : q.body);
  let prevDay = "";

  return (
    <>
      <section aria-label={`Messages in ${props.groupName}`} className="card space-y-3 p-3">
        {hasOlder && (
          <button type="button" onClick={loadOlder} disabled={loadingOlder} className="btn btn-outline min-h-12 w-full text-sm">{loadingOlder ? "Loading…" : "Load earlier messages"}</button>
        )}
        {items.length === 0 && (
          <p className="p-2 text-sm text-muted">{kind === "channel" ? (canWrite ? "Post the first announcement. Every reader sees it here." : "No announcements yet.") : "Say hello to the group. Only its members can read this."}</p>
        )}
        <ol id="chat-messages" className="space-y-2" aria-live="polite" aria-relevant="additions">
          {items.map((m, i) => {
            const mine = m.sender_id === me;
            const day = dayKey(m.created_at);
            const showDay = day !== prevDay;
            prevDay = day;
            const off = Boolean(m.hidden_at || m.removed_at);
            const hint = !mine && !off ? scamHint(m.body) : null;
            const quoted = m.reply_to ? byId.get(m.reply_to) : undefined;
            const myReaction = reactions.find((r) => r.message_id === m.id && r.user_id === me)?.emoji;
            const mentionsMe = !mine && m.mentions?.includes(me);
            const isLast = i === items.length - 1;
            const showName = !mine && kind !== "channel" && (i === 0 || items[i - 1].sender_id !== m.sender_id || showDay);
            return (
              <li key={m.client_id ?? m.id} id={isLast && m.id !== firstUnreadId ? "latest" : m.id === firstUnreadId ? "first-unread" : undefined} className="scroll-mt-24 scroll-mb-40">
                {showDay && <p className="my-2 text-center text-xs font-semibold text-muted"><span className="rounded-full bg-bg-soft px-3 py-1">{dayLabel(m.created_at)}</span></p>}
                {m.id === firstUnreadId && i > 0 && <p className="my-2 flex items-center gap-2 text-xs font-bold text-flame"><span className="h-px flex-1 bg-flame/40" />New messages<span className="h-px flex-1 bg-flame/40" /></p>}
                <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div id={`m-${m.id}`} className={`relative max-w-[85%] rounded-2xl transition-shadow ${mine ? "text-right" : ""} ${kind === "channel" ? "max-w-full flex-1" : ""}`}>
                    {showName && <p className="mb-0.5 px-1 text-left text-xs font-bold text-primary">{nameOf(m.sender_id)}</p>}
                    {m.reply_to && !off && <div className="mb-1"><ReplyQuote who={quoted ? nameOf(quoted.sender_id) : "Reply"} text={quoteText(quoted)} onJump={quoted ? () => jumpTo(quoted.id) : undefined} /></div>}
                    <p className={`whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-left ${off ? "bg-bg-soft italic text-muted" : mine ? `bg-primary text-primary-fg ${m.status === "failed" ? "opacity-70" : ""}` : mentionsMe ? "border border-flame bg-flame/10" : "bg-bg-soft"}`}>
                      <span className="sr-only">{nameOf(m.sender_id)}: </span>
                      {m.hidden_at ? "An admin hid this message." : m.removed_at ? "Message removed" : mentionParts(m.body, allNames).map((p, k) => (p.mention ? <strong key={k}>{p.text}</strong> : <span key={k}>{p.text}</span>))}
                    </p>
                    {!off && <ReactionChips big list={reactions.filter((r) => r.message_id === m.id)} me={me} onTap={(e) => void react(m, e === myReaction ? null : e)} />}
                    {hint && <p role="note" className="mt-1 rounded-xl border border-warn/40 bg-warn-soft px-3 py-2 text-left text-xs font-semibold">⚠️ {SCAM_TEXT[hint]}</p>}
                    <p className={`mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted ${mine ? "justify-end" : ""}`}>
                      {m.status === "sent" && <time dateTime={m.created_at}>{timeOf(m.created_at)}</time>}
                      {m.edited_at && !off && <span>Edited</span>}
                      {mentionsMe && !off && <span className="font-bold text-flame">Mentions you</span>}
                      {mine && m.status === "sending" && <span>Sending…</span>}
                      {mine && m.status === "sent" && <span aria-label="Sent">✓ Sent</span>}
                      {mine && m.status === "failed" && (
                        <span className="inline-flex flex-wrap items-center gap-2 text-danger">
                          <span role="alert">{m.error ?? GROUP_ERRORS.failed}</span>
                          <button type="button" onClick={() => retry(m)} className="inline-flex min-h-12 items-center font-bold underline">Retry</button>
                        </span>
                      )}
                      {m.status === "sent" && (!off || admin) && (
                        <button type="button" onClick={() => setMenuFor(menuFor === m.id ? null : m.id)} aria-haspopup="menu" aria-expanded={menuFor === m.id}
                          aria-label={`Options for this message from ${nameOf(m.sender_id)}`}
                          className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-full text-base font-bold hover:bg-bg-soft">⋯</button>
                      )}
                      {!mine && !off && m.status === "sent" && (
                        <Link href={`/report?${new URLSearchParams({ type: "group_message", id: m.id, back: props.backPath })}`} className="inline-flex min-h-12 items-center underline" aria-label={`Report this message from ${nameOf(m.sender_id)}`}>Report</Link>
                      )}
                    </p>
                    {menuFor === m.id && (
                      <MessageMenu mine={mine} canEdit={mine && !off && editOpen(m)} canRemove={mine && !m.removed_at} myReaction={myReaction}
                        canReply={canWrite && !off} removeNote="Remove for everyone in the group? It shows &quot;Message removed&quot;."
                        extra={admin && !mine ? [m.hidden_at ? { label: "Show again", icon: "👁️", onClick: () => void hide(m, false) } : { label: "Hide for everyone", icon: "🙈", onClick: () => void hide(m, true) }] : undefined}
                        onReact={(e) => void react(m, e)} onReply={() => { setMenuFor(null); setReplyTo(m); requestAnimationFrame(() => boxRef.current?.focus()); }}
                        onCopy={() => copy(m)} onEdit={() => startEdit(m)} onRemove={() => void remove(m)} onClose={() => setMenuFor(null)} />
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <p className="min-h-5 text-sm italic text-muted" aria-live="polite">{typing ? `${typing} is typing…` : ""}</p>
      </section>

      {awayFromBottom && (
        <button type="button" onClick={() => toBottom()} aria-label="Jump to the newest message"
          className="fixed bottom-[calc(var(--bottom-bar)+7rem)] right-4 z-30 grid size-12 place-items-center rounded-full bg-primary text-xl text-primary-fg shadow-lg">↓</button>
      )}

      {canWrite ? (
        <form onSubmit={submit} data-chat-composer className="card sticky bottom-[var(--bottom-bar)] z-20 space-y-2 p-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
          <label htmlFor="group-body" className="sr-only">{editing ? "Edit your message" : kind === "channel" ? "Your announcement" : "Your message"}</label>
          {notice && <p role="status" className="flex items-center justify-between gap-2 rounded-xl bg-bg-soft px-3 text-sm font-semibold">{notice}<button type="button" onClick={() => setNotice(null)} aria-label="Close" className="grid min-h-12 min-w-12 place-items-center">✕</button></p>}
          {replyTo && <ReplyQuote who={`Replying to ${nameOf(replyTo.sender_id)}`} text={quoteText(replyTo)} onClose={() => setReplyTo(null)} />}
          {editing && <ReplyQuote who="Editing your message" text={editing.body} onClose={stopEdit} />}
          {suggestions.length > 0 && (
            <ul role="listbox" aria-label="Mention a member" className="max-h-56 overflow-y-auto rounded-xl border border-line bg-bg">
              {suggestions.map(([id, n]) => (
                <li key={id} role="option" aria-selected={false}>
                  <button type="button" onClick={() => pick(id, n)} className="flex min-h-12 w-full items-center gap-2 px-3 text-left text-sm font-semibold hover:bg-bg-soft">@{n}</button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-end gap-2">
            <textarea ref={boxRef} id="group-body" rows={1} required maxLength={MESSAGE_MAX} value={text} onChange={onType} onKeyDown={onKey}
              placeholder={editing ? "Edit your message…" : kind === "channel" ? "Write an announcement…" : "Write to the group… (type @ to mention)"} enterKeyHint="enter"
              className="input max-h-40 min-h-12 w-full flex-1 resize-none text-[16px] [field-sizing:content]" />
            <button type="submit" disabled={!text.trim()} aria-label={editing ? "Save edit" : "Send"}
              className="btn btn-primary grid min-h-12 min-w-12 shrink-0 place-items-center rounded-full px-4 font-bold disabled:opacity-50">{editing ? "Save" : "Send"}</button>
          </div>
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-muted">{kind === "channel" ? "Everyone who reads this channel sees your announcement." : "Everyone in the group sees what you write. Never share passwords or one-time codes."}</p>
            <ChatSoundToggle className="-my-2 shrink-0" />
          </div>
        </form>
      ) : (
        <p className="card p-3 text-sm text-muted">{kind === "channel" ? "Only admins post here. You can read and react to every announcement." : "You can't write in this group right now."}</p>
      )}
    </>
  );
}
