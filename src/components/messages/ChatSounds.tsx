"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { CHAT_SOUND_EVENT, chatSoundOn, playChatSound, primeChatSounds, setChatSound } from "@/lib/chat-sound";

/** The chat a member has open right now. ChatRoom sets it, so a message there isn't announced twice. */
export const OPEN_CHAT = { id: null as string | null };

const FRESH_MS = 60_000;

/**
 * Plays the "Flame spark" when a message arrives for the member anywhere in the member app, on FLAME PH or on another
 * site's chat that reports to the one inbox (0067). Realtime follows row level security, so only the member's own
 * conversations and chats ever arrive. Old changes (a read receipt, a catch-up after waking) make no sound.
 */
export function ChatAlerts() {
  useEffect(() => {
    primeChatSounds();
    const supabase = createClient();
    if (!supabase) return;
    let stop = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    const heard = new Map<string, string>();
    const isNew = (key: string, at: string | null | undefined) => {
      if (!at) return false;
      const before = heard.get(key);
      heard.set(key, at);
      return before ? at > before : Date.now() - new Date(at).getTime() < FRESH_MS;
    };
    void supabase.auth.getSession().then(({ data }) => {
      const me = data.session?.user.id;
      if (stop || !me) return;
      supabase.realtime.setAuth(data.session!.access_token);
      type Conv = { id: string; last_sender_id: string | null; last_message_at: string | null };
      type Linked = { id: string; unread: number; last_at: string; hidden_at: string | null };
      const onConv = (p: { new: unknown }) => {
        const c = p.new as Conv;
        if (!c?.id || !c.last_sender_id || c.last_sender_id === me) return;
        if (!isNew(`c:${c.id}`, c.last_message_at) || OPEN_CHAT.id === c.id) return;
        // A chat the member muted (0068) stays quiet. Before that update the check fails and the sound plays.
        void supabase.from("conversation_settings").select("muted").eq("conversation_id", c.id).eq("user_id", me).maybeSingle()
          .then(({ data: s }) => { if (!(s as { muted?: boolean } | null)?.muted) playChatSound("message"); }, () => playChatSound("message"));
      };
      const onLinked = (p: { new: unknown }) => {
        const t = p.new as Linked;
        if (!t?.id || t.hidden_at || !(t.unread > 0)) return;
        if (isNew(`l:${t.id}`, t.last_at)) playChatSound("message");
      };
      channel = supabase.channel(`chat-alerts:${me}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "conversations", filter: `member_a=eq.${me}` }, onConv)
        .on("postgres_changes", { event: "*", schema: "public", table: "conversations", filter: `member_b=eq.${me}` }, onConv)
        .on("postgres_changes", { event: "*", schema: "public", table: "linked_threads", filter: `user_id=eq.${me}` }, onLinked)
        .subscribe();
    });
    return () => {
      stop = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, []);
  return null;
}

/** "Sounds on / off" switch for the chat screens. Kept on this device. */
export function ChatSoundToggle({ className = "" }: { className?: string }) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const read = () => setOn(chatSoundOn());
    read();
    window.addEventListener(CHAT_SOUND_EVENT, read);
    return () => window.removeEventListener(CHAT_SOUND_EVENT, read);
  }, []);
  return (
    <button type="button" aria-pressed={on} onClick={() => { const next = !on; setChatSound(next); if (next) playChatSound("message"); }}
      className={`inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-semibold text-muted hover:text-fg ${className}`}
      title={on ? "Turn chat sounds off" : "Turn chat sounds on"}>
      <span aria-hidden>{on ? "🔔" : "🔕"}</span>{on ? "Sounds on" : "Sounds off"}
    </button>
  );
}
