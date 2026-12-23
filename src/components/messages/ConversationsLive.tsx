"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";
import { isRestoredRender } from "@/lib/live-counts";

/**
 * Messages list: re-reads the list the moment one of the member's conversations changes (a new message, or the other
 * member reading it), or one of their chats on another site does. Realtime follows row level security, so only the member's own conversations ever arrive (0066).
 * If the live connection is down, the page still checks every minute.
 */
export function ConversationsLive({ me, renderId }: { me: string; renderId?: string }) {
  const router = useRouter();
  // Back button (23 Dec 2026): the browser shows the list it kept from before, with chats you have since read still
  // marked unread. A list seen before is read again at once.
  useEffect(() => {
    if (renderId && isRestoredRender(renderId)) router.refresh();
  }, [router, renderId]);
  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    let timer: number | undefined;
    let stop = false;
    const refresh = () => { window.clearTimeout(timer); timer = window.setTimeout(() => router.refresh(), 250); };
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void supabase.auth.getSession().then(({ data }) => {
      if (stop) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      channel = supabase.channel(`conversations:${me}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "conversations", filter: `member_a=eq.${me}` }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "conversations", filter: `member_b=eq.${me}` }, refresh)
        // Chats on the other sites (0067): a site reported a new message or a read.
        .on("postgres_changes", { event: "*", schema: "public", table: "linked_threads", filter: `user_id=eq.${me}` }, refresh)
        .subscribe();
    });
    const wake = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", wake);
    const net = window.setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 60000);
    return () => {
      stop = true;
      window.clearTimeout(timer);
      window.clearInterval(net);
      document.removeEventListener("visibilitychange", wake);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [router, me]);
  return null;
}
