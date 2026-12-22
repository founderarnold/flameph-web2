import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { Avatar, EmptyState, Notice } from "@/components/ui";
import { memberCards } from "@/lib/people";
import { hasUnread, MSG_ERRORS, otherMember, shortTime, type Conversation } from "@/lib/messages";
import { cleanFilter, FILTERS, KIND_LABELS, openHref, SOURCE_NAMES, isChatSource, type FilterKey } from "@/lib/linked-threads";
import { ConversationsLive } from "@/components/messages/ConversationsLive";
import { ChatSoundToggle } from "@/components/messages/ChatSounds";
import { hideLinkedThread } from "@/app/account/message-actions";

export const metadata = { title: "Messages", robots: { index: false } };

type Linked = {
  id: string; source: string; kind: string; title: string; other_name: string | null; path: string;
  is_business: boolean; unread: number; last_at: string;
};
type Row =
  | { type: "flame"; at: string; unread: boolean; c: Conversation }
  | { type: "linked"; at: string; unread: boolean; t: Linked };

/**
 * Messages: one inbox. Every FLAME PH conversation the member is in, plus their chats on MarketplacePH, Manager's Pizza
 * and NegosyoDepot (0067), newest first. FLAME PH conversations open here; a chat from another site opens on that site,
 * signed in through FLAME PH. Only names, titles and unread counts come from the other sites, never message text.
 */
export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ msg_error?: string; f?: string }> }) {
  const { supabase, user } = await requireUser("/messages");
  const sp = await searchParams;
  const filter = cleanFilter(sp.f);
  const [own, other] = await Promise.all([
    supabase.from("conversations").select("*")
      .or(`member_a.eq.${user.id},member_b.eq.${user.id}`).not("last_message_at", "is", null)
      .order("last_message_at", { ascending: false }).limit(100),
    // Before the 0067 database update this table doesn't exist yet: the list then shows FLAME PH messages only.
    supabase.from("linked_threads").select("id, source, kind, title, other_name, path, is_business, unread, last_at")
      .eq("user_id", user.id).is("hidden_at", null).order("last_at", { ascending: false }).limit(100),
  ]);
  const convs = (own.data ?? []) as Conversation[];
  const linked = other.error ? [] : ((other.data ?? []) as Linked[]).filter((t) => isChatSource(t.source));
  const cards = await memberCards(supabase, convs.map((c) => otherMember(c, user.id)));
  const err = sp.msg_error ? MSG_ERRORS[sp.msg_error] ?? MSG_ERRORS.failed : null;

  const all: Row[] = [
    ...convs.map((c): Row => ({ type: "flame", at: c.last_message_at ?? c.created_at, unread: hasUnread(c, user.id), c })),
    ...linked.map((t): Row => ({ type: "linked", at: t.last_at, unread: t.unread > 0, t })),
  ].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const keep = (r: Row, f: FilterKey) =>
    f === "all" ? true
      : f === "unread" ? r.unread
      : f === "business" ? r.type === "linked" && r.t.is_business
      : f === "flameph" ? r.type === "flame"
      : r.type === "linked" && r.t.source === f;
  const rows = all.filter((r) => keep(r, filter));
  // Show a site's chip only when the member has chats there (All, Unread and FLAME PH always show).
  const chips = FILTERS.filter((f) => ["all", "unread", "flameph"].includes(f.key) || f.key === filter || all.some((r) => keep(r, f.key)));
  const unreadTotal = all.filter((r) => r.unread).length;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <ConversationsLive me={user.id} />
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-2xl font-bold">Messages</h1>
        <div className="flex items-center gap-1">
          <ChatSoundToggle />
          <Link href="/workspace/inbox" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Business inbox</Link>
        </div>
      </div>
      <p className="text-sm text-muted">
        Your chats on FLAME PH, MarketplacePH, NegosyoDepot and Manager&apos;s Pizza in one list. Chats from other sites open on that site.
      </p>
      <nav aria-label="Show" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex gap-2 pb-1">
          {chips.map((f) => {
            const on = f.key === filter;
            return (
              <li key={f.key} className="shrink-0">
                <Link href={f.key === "all" ? "/messages" : `/messages?f=${f.key}`} aria-current={on ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold ${on ? "border-primary bg-primary text-white" : "border-line bg-bg hover:bg-bg-soft"}`}>
                  {f.label}{f.key === "unread" && unreadTotal > 0 ? ` (${unreadTotal})` : ""}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {err && <div role="alert"><Notice tone="danger">{err}</Notice></div>}
      {own.error ? (
        <Notice tone="info">{MSG_ERRORS.unavailable}</Notice>
      ) : all.length === 0 ? (
        <EmptyState title="No messages yet." text="Open a member's page and tap Message, or reply to a member's inquiry from your Leads." cta={{ href: "/members", label: "Find members" }} />
      ) : rows.length === 0 ? (
        <EmptyState title={filter === "unread" ? "You're all caught up." : "No chats here yet."} text="Pick another filter to see your other chats." cta={{ href: "/messages", label: "Show all" }} />
      ) : (
        <ul className="card divide-y divide-line">
          {rows.map((r) => r.type === "flame" ? <FlameRow key={`f${r.c.id}`} c={r.c} me={user.id} unread={r.unread} name={cards.get(otherMember(r.c, user.id))?.name ?? "FLAME PH member"} /> : <LinkedRow key={`l${r.t.id}`} t={r.t} />)}
        </ul>
      )}
    </div>
  );
}

function FlameRow({ c, me, unread, name }: { c: Conversation; me: string; unread: boolean; name: string }) {
  return (
    <li>
      <Link href={`/messages/${c.id}#latest`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-bg-soft"
        aria-label={`${name}${unread ? ", new message" : ""}`}>
        <Avatar name={name} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={`truncate ${unread ? "font-extrabold" : "font-semibold"}`}>{name}</span>
            {c.last_message_at && <span className="shrink-0 text-xs text-muted">{shortTime(c.last_message_at)}</span>}
          </span>
          <span className={`block truncate text-sm ${unread ? "font-semibold text-fg" : "text-muted"}`}>
            {c.last_sender_id === me ? "You: " : ""}{c.last_preview}
          </span>
        </span>
        {unread && <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-flame" />}
      </Link>
    </li>
  );
}

function LinkedRow({ t }: { t: Linked }) {
  const href = openHref(t.source, t.path);
  const site = isChatSource(t.source) ? SOURCE_NAMES[t.source] : "";
  const name = t.other_name ?? t.title;
  const unread = t.unread > 0;
  const body = (
    <>
      <Avatar name={name} size={40} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={`truncate ${unread ? "font-extrabold" : "font-semibold"}`}>{name}</span>
          <span className="shrink-0 text-xs text-muted">{shortTime(t.last_at)}</span>
        </span>
        <span className={`block truncate text-sm ${unread ? "font-semibold text-fg" : "text-muted"}`}>
          {t.other_name ? `${t.title} · ` : ""}{KIND_LABELS[t.kind] ?? "Chat"}
        </span>
        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-bg-soft px-2 py-0.5 text-xs font-semibold text-muted">
          {site}{t.is_business ? " · Business" : ""}<span aria-hidden>↗</span>
        </span>
      </span>
      {unread && <span className="min-w-6 shrink-0 rounded-full bg-flame px-1.5 text-center text-xs font-bold text-white">{t.unread > 99 ? "99+" : t.unread}</span>}
    </>
  );
  return (
    <li className="flex items-center">
      {href ? (
        <a href={href} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-bg-soft"
          aria-label={`${name}, ${site}${unread ? `, ${t.unread} new` : ""}. Opens ${site}.`}>{body}</a>
      ) : (
        <div className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3">{body}</div>
      )}
      <form action={hideLinkedThread} className="shrink-0 pr-2">
        <input type="hidden" name="id" value={t.id} />
        <button type="submit" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 text-xs font-semibold text-muted hover:bg-bg-soft"
          aria-label={`Hide ${name} from this list`}>Hide</button>
      </form>
    </li>
  );
}
