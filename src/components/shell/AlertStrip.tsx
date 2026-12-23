"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { RECOUNT_EVENT, shareCounts } from "@/lib/live-counts";

type Counts = { unread: number; inbox: number };
const KEY = "flame-alert-strip-dismissed";
const EVERY = 60_000; // safety net: once a minute while the page is on screen (Realtime and page moves do the rest)

/**
 * Top alert strip for signed-in members, on phones and computers (owner, 14 Dec 2026): right under the header, it says
 * when there are unread messages or new inquiries and updates, with one tap to open them. It checks again every minute
 * while the page is on screen (and when the member comes back to it), so new messages show up without a reload, and the
 * browser tab title shows the number. The member can hide it; it comes back when something new arrives.
 * Hidden on the Messages and Inbox screens themselves.
 */
export function AlertStrip({ initial }: { initial: Counts }) {
  const [c, setC] = useState<Counts>(initial);
  const [hiddenAt, setHiddenAt] = useState<Counts | null>(null);
  const [fresh, setFresh] = useState(false);
  const last = useRef(initial);
  const path = usePathname() ?? "";

  useEffect(() => {
    try { const v = sessionStorage.getItem(KEY); if (v) setHiddenAt(JSON.parse(v)); } catch { /* private mode */ }
  }, []);

  // A new page from the server brings fresh counts.
  const { unread: u0, inbox: i0 } = initial;
  useEffect(() => { setC({ unread: u0, inbox: i0 }); last.current = { unread: u0, inbox: i0 }; shareCounts({ unread: u0, inbox: i0 }); }, [u0, i0]);

  // Live counts (23 Dec 2026). Before, the numbers were checked once a minute and the header kept the number it was
  // drawn with until a full reload, so a chat already read and answered could still show as unread. Now they are
  // read again: the moment one of the member's chats changes (a new message, or a read, through Realtime), when a chat
  // screen asks (askRecount after reading or sending), on every move to another page, when the phone wakes up, and
  // once a minute as a safety net. Every badge on the page follows (src/lib/live-counts.ts).
  const check = useRef<() => void>(() => {});
  useEffect(() => {
    let stop = false;
    let busy = false;
    let again = false;
    let soon: number | undefined;
    const read = async () => {
      if (document.visibilityState !== "visible") return;
      if (busy) { again = true; return; }
      busy = true;
      const asked = Date.now();
      try {
        const r = await fetch("/api/me/alerts", { cache: "no-store" });
        if (!r.ok) return;
        const n = (await r.json()) as Counts;
        if (stop || typeof n.unread !== "number") return;
        if (n.unread > last.current.unread || n.inbox > last.current.inbox) {
          setFresh(true);
          window.setTimeout(() => setFresh(false), 4000);
        }
        last.current = n;
        setC(n);
        shareCounts(n, asked);
      } catch { /* offline: try again next time */ } finally {
        busy = false;
        if (again && !stop) { again = false; void read(); }
      }
    };
    const later = () => { window.clearTimeout(soon); soon = window.setTimeout(() => { void read(); }, 300); };
    check.current = later;
    const id = window.setInterval(read, EVERY);
    const onShow = () => { if (document.visibilityState === "visible") later(); };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener(RECOUNT_EVENT, later);
    window.addEventListener("pageshow", later);

    // Realtime: the member's own chats only (row level security, 0066/0067).
    const supabase = createClient();
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    if (supabase) {
      void supabase.auth.getSession().then(({ data }) => {
        const me = data.session?.user.id;
        if (stop || !me) return;
        supabase.realtime.setAuth(data.session!.access_token);
        channel = supabase.channel(`shell-counts:${me}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "conversations", filter: `member_a=eq.${me}` }, later)
          .on("postgres_changes", { event: "*", schema: "public", table: "conversations", filter: `member_b=eq.${me}` }, later)
          .on("postgres_changes", { event: "*", schema: "public", table: "linked_threads", filter: `user_id=eq.${me}` }, later)
          .subscribe();
      }).catch(() => {});
    }
    return () => {
      stop = true;
      window.clearInterval(id);
      window.clearTimeout(soon);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener(RECOUNT_EVENT, later);
      window.removeEventListener("pageshow", later);
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, []);

  // Moving to another page: the header isn't drawn again, so read the counts again.
  const firstPath = useRef(true);
  useEffect(() => {
    if (firstPath.current) { firstPath.current = false; return; }
    check.current();
  }, [path]);

  // Browser tab title: "(3) Home | FLAME PH" while something is waiting.
  const total = c.unread + c.inbox;
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\+?\)\s*/, "");
    document.title = total > 0 ? `(${total > 99 ? "99+" : total}) ${base}` : base;
  }, [total, path]);

  const onMessages = path.startsWith("/messages");
  const onInbox = path.startsWith("/workspace/inbox");
  const showMsgs = c.unread > 0 && !onMessages;
  const showInbox = c.inbox > 0 && !onInbox;
  const dismissed = hiddenAt && c.unread <= hiddenAt.unread && c.inbox <= hiddenAt.inbox;
  if ((!showMsgs && !showInbox) || dismissed) return null;

  const hide = () => {
    setHiddenAt(c);
    try { sessionStorage.setItem(KEY, JSON.stringify(c)); } catch { /* private mode */ }
  };
  const plural = (n: number, one: string, many: string) => `${n > 99 ? "99+" : n} ${n === 1 ? one : many}`;

  return (
    <div role="status" aria-live="polite" data-shell="alert-strip"
      className={`border-t border-white/20 bg-gradient-to-r from-primary to-[#0a4fc4] text-white ${fresh ? "animate-pulse motion-reduce:animate-none" : ""}`}>
      <div className="container-x flex min-h-11 items-center gap-2 text-sm">
        <span aria-hidden className="relative grid size-7 shrink-0 place-items-center rounded-full bg-white/15">
          🔔
          <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-flame motion-safe:animate-ping" />
          <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-flame" />
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0">
          {showMsgs && (
            <Link prefetch={false} href="/messages" className="inline-flex min-h-11 items-center gap-1 font-bold underline-offset-2 hover:underline">
              <span aria-hidden>💬</span> <span className="sm:hidden">{plural(c.unread, "message", "messages")}</span><span className="hidden sm:inline">{plural(c.unread, "new message", "new messages")}</span>
            </Link>
          )}
          {showInbox && (
            <Link prefetch={false} href="/workspace/inbox" className="inline-flex min-h-11 items-center gap-1 font-bold underline-offset-2 hover:underline">
              <span aria-hidden>📥</span> <span className="sm:hidden">{plural(c.inbox, "inquiry/update", "inquiries/updates")}</span><span className="hidden sm:inline">{plural(c.inbox, "inquiry or update", "inquiries and updates")}</span>
            </Link>
          )}
        </span>
        <button type="button" onClick={hide} aria-label="Hide this alert until something new arrives"
          className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-lg hover:bg-white/15">×</button>
      </div>
    </div>
  );
}
