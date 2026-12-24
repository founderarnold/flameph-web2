import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { Avatar, EmptyState, Notice } from "@/components/ui";
import { memberCards } from "@/lib/people";
import { memberPhotos } from "@/lib/business-card";
import { hasUnread, isRequest, MSG_ERRORS, otherMember, shortTime, theirReadAt, type ChatSetting, type Conversation } from "@/lib/messages";
import { cleanFilter, FILTERS, KIND_LABELS, openHref, SOURCE_NAMES, isChatSource, type FilterKey } from "@/lib/linked-threads";
import { ConversationsLive } from "@/components/messages/ConversationsLive";
import { ChatSoundToggle } from "@/components/messages/ChatSounds";
import { hideLinkedThread, setConversationSetting } from "@/app/account/message-actions";
import { groupUnread, kindIcon, kindLabel, sortGroups, type GroupChat } from "@/lib/group-chats";
import type { TeamInbox } from "@/lib/team-inbox";
import { after } from "next/server";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { unreadMessages } from "@/lib/member-shell-data";
import { ChatProblemForm, PilotNotice } from "@/components/messages/ChatPilot";
import { shownInMessages } from "@/lib/unread-count";
import { QuickReply } from "@/components/messages/QuickReply";
import { showCallButton } from "@/lib/calls";
import { partnerLinkPath, isLinkRef, isLinkSource } from "@/lib/partner-links";

export const metadata = { title: "Messages", robots: { index: false } };

type Linked = {
  id: string; source: string; ref: string; kind: string; title: string; other_name: string | null; path: string;
  is_business: boolean; unread: number; last_at: string;
};
type Row =
  | { type: "flame"; at: string; unread: boolean; c: Conversation; s?: ChatSetting }
  | { type: "linked"; at: string; unread: boolean; t: Linked };

/**
 * Messages: one inbox. Every FLAME PH conversation the member is in, plus their chats on MarketplacePH, Manager's Pizza
 * and NegosyoDepot (0067), newest first. FLAME PH conversations open here; a chat from another site opens on that site,
 * signed in through FLAME PH. Only names, titles and unread counts come from the other sites, never message text.
 */
type Hit = { message_id: string; conversation_id: string; sender_id: string; body: string; created_at: string };
type View = "chats" | "requests" | "archived" | "groups";

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ msg_error?: string; f?: string; v?: string; q?: string; problem?: string }> }) {
  const { supabase, user } = await requireUser("/messages");
  const sp = await searchParams;
  const filter = cleanFilter(sp.f);
  const view: View = sp.v === "requests" || sp.v === "archived" || sp.v === "groups" ? sp.v : "chats";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  // Chat launch switches (0073): a phase that is switched off (or on for the pilot only) is left out of this page.
  const sw = await myChatSwitches(supabase, user.id);
  const [own, other, settingsRes, friendsRes, found] = await Promise.all([
    supabase.from("conversations").select("*")
      .or(`member_a.eq.${user.id},member_b.eq.${user.id}`).not("last_message_at", "is", null)
      .order("last_message_at", { ascending: false }).limit(100),
    // Before the 0067 database update this table doesn't exist yet: the list then shows FLAME PH messages only.
    supabase.from("linked_threads").select("id, source, ref, kind, title, other_name, path, is_business, unread, last_at")
      .eq("user_id", user.id).is("hidden_at", null).order("last_at", { ascending: false }).limit(100),
    // Phase 3 (0068): my pin/mute/archive switches and Requests. Before that update these fail and the list works as before.
    supabase.from("conversation_settings").select("conversation_id, pinned_at, muted, archived_at, accepted_at").eq("user_id", user.id).limit(1000),
    supabase.from("friendships").select("requester_id, addressee_id").eq("status", "accepted").or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`).limit(5000),
    q.length >= 2 ? supabase.rpc("search_my_messages", { p_q: q, p_limit: 30 }) : Promise.resolve({ data: null, error: null }),
  ]);
  // Phase 4 (0070): group chats, the chapter's group and the announcement channels. Before that update: none.
  // Phase 5 (0071): business chats. The team's side lives in the Team inbox; a customer sees the business's name.
  const [groupsRes, teamRes] = await Promise.all([supabase.rpc("my_group_chats"), supabase.rpc("my_team_inboxes")]);
  const teamInboxes = (teamRes.error || !sw.on.team ? [] : teamRes.data ?? []) as TeamInbox[];
  const teamNew = teamInboxes.reduce((n, x) => n + (x.my_status === "invited" ? 1 : x.unread), 0);
  const hasGroups = !groupsRes.error && sw.on.groups;
  const groups = sortGroups(hasGroups ? (groupsRes.data ?? []) as GroupChat[] : []);
  const groupNew = groups.reduce((n, g) => n + groupUnread(g), 0);
  const comforts = !settingsRes.error && sw.on.comforts;
  const settings = new Map(((settingsRes.data ?? []) as ChatSetting[]).map((x) => [x.conversation_id, x]));
  const friends = new Set(((friendsRes.data ?? []) as { requester_id: string; addressee_id: string }[]).map((f) => (f.requester_id === user.id ? f.addressee_id : f.requester_id)));
  const convs = ((own.data ?? []) as (Conversation & { customer_id?: string | null; business_id?: string | null })[])
    // Business chats are answered from the Team inbox; with the Team inbox switched off, the owner (one of the two
    // members) answers them here, as before Phase 5.
    .filter((c) => shownInMessages(c, user.id, sw.on.team)); // the same rule as the top-bar number (src/lib/unread-count.ts)
  const bizIds = [...new Set(convs.map((c) => c.business_id).filter((x): x is string => Boolean(x)))];
  const { data: bizRows } = bizIds.length ? await supabase.from("businesses").select("id, name").in("id", bizIds) : { data: [] };
  const bizName = new Map(((bizRows ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const chatName = (c: Conversation & { business_id?: string | null }) =>
    (c.business_id && bizName.get(c.business_id)) || cards.get(otherMember(c, user.id))?.name || "FLAME PH member";
  const linked = other.error || !sw.on.hub ? [] : ((other.data ?? []) as Linked[]).filter((t) => isChatSource(t.source));
  const hits = ((found.data ?? []) as Hit[]);
  // Names and photos read together (photos: 0064 member_photos; initials when there is none). Business chats keep initials:
  // their other member is the owner, not the business.
  const [cards, photos] = await Promise.all([
    memberCards(supabase, convs.map((c) => otherMember(c, user.id))),
    memberPhotos(supabase, convs.filter((c) => !c.business_id).map((c) => otherMember(c, user.id))),
  ]);
  const convName = (id: string) => { const c = convs.find((x) => x.id === id); return c ? chatName(c) : "FLAME PH member"; };
  const err = sp.msg_error ? MSG_ERRORS[sp.msg_error] ?? MSG_ERRORS.failed : null;

  const placeOf = (r: Row): View => {
    if (r.type !== "flame" || !comforts) return "chats";
    if (r.s?.archived_at) return "archived";
    return isRequest(r.c, user.id, r.s, friends.has(otherMember(r.c, user.id))) ? "requests" : "chats";
  };
  const every: Row[] = [
    ...convs.map((c): Row => ({ type: "flame", at: c.last_message_at ?? c.created_at, unread: hasUnread(c, user.id), c, s: settings.get(c.id) })),
    ...linked.map((t): Row => ({ type: "linked", at: t.last_at, unread: t.unread > 0, t })),
  ];
  const requestCount = every.filter((r) => placeOf(r) === "requests").length;
  const archivedCount = every.filter((r) => placeOf(r) === "archived").length;
  // Pinned chats first (newest pin on top), then newest message first.
  const pin = (r: Row) => (r.type === "flame" ? r.s?.pinned_at ?? "" : "");
  const all: Row[] = every.filter((r) => placeOf(r) === view)
    .sort((a, b) => (pin(a) < pin(b) ? 1 : pin(a) > pin(b) ? -1 : a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const keep = (r: Row, f: FilterKey) =>
    f === "all" ? true
      : f === "unread" ? r.unread
      : f === "business" ? r.type === "linked" && r.t.is_business
      : f === "flameph" ? r.type === "flame"
      : r.type === "linked" && r.t.source === f;
  const rows = all.filter((r) => keep(r, filter));
  // Step 10, quick inbox: a Call button on chats where a call is allowed (the same check as the chat page), first 30 only.
  const quick = sw.on.quick_inbox && view === "chats";
  const callable = new Set<string>();
  if (quick && sw.on.voice_calls) {
    const firstFlame = rows.filter((r): r is Extract<Row, { type: "flame" }> => r.type === "flame").slice(0, 30);
    const answers = await Promise.all(firstFlame.map((r) => supabase.rpc("call_permission", { p_conversation: r.c.id, p_kind: "voice" })));
    answers.forEach((a, i) => { if (!a.error && showCallButton(a.data)) callable.add(firstFlame[i].c.id); });
  }
  const chatApp = process.env.NEXT_PUBLIC_CHAT_APP_URL;
  // Show a site's chip only when the member has chats there (All, Unread and FLAME PH always show).
  const chips = FILTERS.filter((f) => ["all", "unread", "flameph"].includes(f.key) || f.key === filter || all.some((r) => keep(r, f.key)));
  const unreadTotal = all.filter((r) => r.unread).length;

  // Pilot measuring (0073): does the top-bar number agree with this list? n1 = the top bar's number (same request, so
  // no extra database call), n2 = chats shown as unread in any folder. Saved after the page is sent; numbers only.
  if (sw.on.metrics && !q) {
    const shownUnread = every.filter((r) => r.unread).length + (hasGroups ? groups.filter((g) => groupUnread(g) > 0).length : 0);
    const badge = await unreadMessages();
    after(async () => { await supabase.rpc("log_chat_events", { p_events: [{ kind: "unread_check", n1: badge, n2: shownUnread, place: "list" }] }); });
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <ConversationsLive me={user.id} renderId={globalThis.crypto.randomUUID()} />
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-2xl font-bold">Messages</h1>
        <div className="flex items-center gap-1">
          <ChatSoundToggle />
          {quick && chatApp && /^https:\/\//.test(chatApp) && (
            <a href={chatApp} data-open-chat-app className="inline-flex min-h-12 items-center gap-1 rounded-full bg-primary px-3 text-sm font-semibold text-white">Open FLAME PH CHAT</a>
          )}
          {sw.on.voice_calls && (
            <Link href="/messages/calls" className="inline-flex min-h-12 items-center gap-1 rounded-full border border-primary px-3 text-sm font-semibold text-primary">
              <span aria-hidden>📞</span> Calls
            </Link>
          )}
          {teamInboxes.length > 0 && (
            <Link href="/messages/team" className="inline-flex min-h-12 items-center gap-1 rounded-full border border-primary px-3 text-sm font-semibold text-primary">
              Team inbox{teamNew > 0 && <span className="rounded-full bg-flame px-1.5 text-xs text-white">{teamNew > 99 ? "99+" : teamNew}</span>}
            </Link>
          )}
          <Link href="/workspace/inbox" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Business inbox</Link>
        </div>
      </div>
      <p className="text-sm text-muted">
        {sw.on.hub ? <>Your chats on FLAME PH, MarketplacePH, NegosyoDepot and Manager&apos;s Pizza in one list. Chats from other sites open on that site.</>
          : <>Your FLAME PH chats. Chats on MarketplacePH, NegosyoDepot and Manager&apos;s Pizza are in each site&apos;s own inbox.</>}
      </p>
      {sw.on.metrics && <PilotNotice />}
      {comforts && (
        <form role="search" action="/messages" className="flex gap-2">
          <label htmlFor="msg-q" className="sr-only">Search your FLAME PH messages</label>
          {/* Look and feel (24 Dec 2026): a rounded search bar with a magnifier, like other chat apps. */}
          <span className="relative min-w-0 flex-1">
            <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input id="msg-q" name="q" type="search" defaultValue={q} minLength={2} maxLength={80} placeholder="Search messages"
              className="input min-h-12 w-full rounded-full pl-11 text-[16px]" enterKeyHint="search" />
          </span>
          <button className="btn btn-primary min-h-12 rounded-full px-4">Search</button>
        </form>
      )}
      {comforts && q.length >= 2 && (
        <section aria-labelledby="hits-h" className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="hits-h" className="font-bold">{hits.length ? `Found in ${hits.length === 30 ? "30+" : hits.length} message${hits.length === 1 ? "" : "s"}` : `Nothing found for “${q}”`}</h2>
            <Link href="/messages" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Clear search</Link>
          </div>
          {hits.length > 0 && (
            <ul className="card divide-y divide-line">
              {hits.map((h) => (
                <li key={h.message_id}>
                  <Link href={`/messages/${h.conversation_id}#m-${h.message_id}`} className="flex min-h-16 flex-col justify-center px-4 py-3 hover:bg-bg-soft">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-semibold">{convName(h.conversation_id)}</span>
                      <span className="shrink-0 text-xs text-muted">{shortTime(h.created_at)}</span>
                    </span>
                    <span className="line-clamp-2 text-sm text-muted">{h.sender_id === user.id ? "You: " : ""}<Highlight text={h.body} q={q} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted">Search looks in your FLAME PH chats only. Chats on other sites are searched on that site.</p>
        </section>
      )}
      {comforts && (hasGroups || requestCount > 0 || archivedCount > 0 || view !== "chats") && (
        <nav aria-label="Folders" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {([["chats", "Chats", 0], ...(hasGroups ? [["groups", "Groups", groupNew] as const] : []), ["requests", "Requests", requestCount], ["archived", "Archived", archivedCount]] as const).map(([v, label, n]) => (
            <Link key={v} href={v === "chats" ? "/messages" : `/messages?v=${v}`} aria-current={view === v ? "page" : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold ${view === v ? "border-flame bg-flame text-white" : "border-line bg-bg hover:bg-bg-soft"}`}>
              {label}{n > 0 ? ` (${n})` : ""}
            </Link>
          ))}
        </nav>
      )}
      {view === "groups" && <GroupList groups={groups} />}
      {view === "chats" && hasGroups && !q && filter === "all" && groups.some((g) => groupUnread(g) > 0) && (
        <section aria-labelledby="gnew-h" className="space-y-2">
          <h2 id="gnew-h" className="text-sm font-bold text-muted">New in your groups</h2>
          <ul className="card divide-y divide-line">{groups.filter((g) => groupUnread(g) > 0).slice(0, 3).map((g) => <GroupRow key={g.id} g={g} />)}</ul>
          <Link href="/messages?v=groups" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">See all groups</Link>
        </section>
      )}
      {view === "requests" && <p className="text-sm text-muted">People who aren&apos;t your friends yet wait here until you accept or reply. They aren&apos;t told that you haven&apos;t answered.</p>}
      {view !== "groups" && <>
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
      ) : view !== "chats" && all.length === 0 ? (
        <EmptyState title={view === "requests" ? "No message requests." : "No archived chats."} text={view === "requests" ? "New chats from people who aren't your friends yet show here." : "Archive a chat to tidy your list. A new message brings it back."} cta={{ href: "/messages", label: "Back to chats" }} />
      ) : all.length === 0 ? (
        <EmptyState title="No messages yet." text="Open a member's page and tap Message, or reply to a member's inquiry from your Leads." cta={{ href: "/members", label: "Find members" }} />
      ) : rows.length === 0 ? (
        <EmptyState title={filter === "unread" ? "You're all caught up." : "No chats here yet."} text="Pick another filter to see your other chats." cta={{ href: "/messages", label: "Show all" }} />
      ) : (
        <ul className="card divide-y divide-line">
          {rows.map((r) => r.type === "flame" ? <FlameRow key={`f${r.c.id}`} c={r.c} s={r.s} me={user.id} unread={r.unread} name={chatName(r.c)} photo={photos.get(otherMember(r.c, user.id)) ?? null} request={view === "requests"} quick={quick} callable={callable.has(r.c.id)} /> : <LinkedRow key={`l${r.t.id}`} t={r.t} quick={quick} calls={sw.on.voice_calls} />)}
        </ul>
      )}
      </>}
      {sw.on.metrics && <ChatProblemForm result={sp.problem} />}
    </div>
  );
}

/** Groups: group chats, the member's chapter group and the announcement channels (0070). */
function GroupList({ groups }: { groups: GroupChat[] }) {
  return (
    <section aria-labelledby="groups-h" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="groups-h" className="font-bold">Groups and channels</h2>
        <Link href="/messages/new-group" className="btn btn-primary min-h-12 px-4">＋ New group</Link>
      </div>
      {groups.length === 0
        ? <EmptyState title="No groups yet." text="Make a group for your suppliers, buyers or team, or join one with an invite link." cta={{ href: "/messages/new-group", label: "Make a group" }} />
        : <ul className="card divide-y divide-line">{groups.map((g) => <GroupRow key={g.id} g={g} />)}</ul>}
      <p className="text-xs text-muted">📣 Channels are announcements from FLAME PH HQ and your chapter: only admins post, everyone reads and reacts.</p>
    </section>
  );
}

function GroupRow({ g }: { g: GroupChat }) {
  const n = groupUnread(g);
  const pending = g.my_status === "pending";
  return (
    <li>
      <Link href={`/messages/g/${g.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-bg-soft"
        aria-label={`${g.name}, ${kindLabel(g)}${pending ? ", waiting for approval" : ""}${g.mentioned ? ", you were mentioned" : ""}${n ? `, ${n} new` : ""}${g.notify === "mentions" ? ", mentions only" : g.notify === "off" ? ", alerts off" : ""}`}>
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-xl">{kindIcon(g.kind)}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={`truncate ${n ? "font-extrabold" : "font-semibold"}`}>{g.name}</span>
            <span className="flex shrink-0 items-center gap-1 text-xs text-muted">
              {g.notify === "off" ? <span aria-hidden title="Alerts off">🔕</span> : g.notify === "mentions" ? <span aria-hidden title="Mentions only">@</span> : null}
              {g.last_message_at && shortTime(g.last_message_at)}
            </span>
          </span>
          <span className="block truncate text-sm text-muted">
            {pending ? "Waiting for an admin to let you in" : `${kindLabel(g)}${g.members ? ` · ${g.members} members` : ""}`}{g.mentioned ? " · Mentions you" : ""}
          </span>
        </span>
        {n > 0 && <span className={`min-w-6 shrink-0 rounded-full px-1.5 text-center text-xs font-bold text-white ${g.mentioned ? "bg-flame" : "bg-primary"}`}>{g.mentioned ? "@" : n > 99 ? "99+" : n}</span>}
      </Link>
    </li>
  );
}

/** Search results show the words found in bold. */
function Highlight({ text, q }: { text: string; q: string }) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  const start = Math.max(0, i - 40);
  return <>{start > 0 ? "…" : ""}{text.slice(start, i)}<mark className="rounded bg-flame/20 px-0.5 font-semibold text-fg">{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

function FlameRow({ c, s, me, unread, name, request, photo, quick = false, callable = false }: { c: Conversation; s?: ChatSetting; me: string; unread: boolean; name: string; request?: boolean; photo?: string | null; quick?: boolean; callable?: boolean }) {
  // Look and feel (24 Dec 2026): a bigger photo, and on my own last message ✓ (sent) or ✓✓ (they have seen it), like other chat apps.
  const mineLast = c.last_sender_id === me;
  const seen = mineLast && Boolean(c.last_message_at && (theirReadAt(c, me) ?? "") >= c.last_message_at);
  return (
    <li className="flex flex-wrap items-center" data-chat-row={c.id}>
      <Link href={`/messages/${c.id}#latest`} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-bg-soft"
        aria-label={`${name}${request ? ", message request" : ""}${s?.pinned_at ? ", pinned" : ""}${s?.muted ? ", muted" : ""}${unread ? ", new message" : ""}`}>
        <Avatar name={name} src={photo} size={48} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={`truncate ${unread ? "font-extrabold" : "font-semibold"}`}>{name}</span>
            <span className="flex shrink-0 items-center gap-1 text-xs text-muted">
              {s?.pinned_at && <span aria-hidden title="Pinned">📌</span>}
              {s?.muted && <span aria-hidden title="Muted">🔕</span>}
              {c.last_message_at && shortTime(c.last_message_at)}
            </span>
          </span>
          <span className={`block truncate text-sm ${unread ? "font-semibold text-fg" : "text-muted"}`}>
            {mineLast && <span role="img" aria-label={seen ? "Seen" : "Sent"} className={`mr-1 font-bold ${seen ? "tracking-[-0.2em] text-primary" : ""}`}>{seen ? "✓✓" : "✓"}</span>}
            {mineLast ? "You: " : ""}{c.last_preview}
          </span>
        </span>
        {unread && <span aria-hidden className="size-3 shrink-0 rounded-full bg-flame ring-2 ring-flame/20" />}
      </Link>
      {quick && callable && (
        <Link href={`/messages/${c.id}?call=ready&from=list#latest`} data-quick-call aria-label={`Call ${name}`} title="Call"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-lg text-primary hover:bg-bg-soft">📞</Link>
      )}
      {quick && !request && <QuickReply conversationId={c.id} name={name} />}
      {request && (
        <form action={setConversationSetting} className="shrink-0 pr-2">
          <input type="hidden" name="id" value={c.id} /><input type="hidden" name="what" value="accept" /><input type="hidden" name="back" value="/messages?v=requests" />
          <button className="btn btn-primary min-h-11 px-3 text-sm" aria-label={`Accept ${name}'s message request`}>Accept</button>
        </form>
      )}
      {s?.archived_at && (
        <form action={setConversationSetting} className="shrink-0 pr-2">
          <input type="hidden" name="id" value={c.id} /><input type="hidden" name="what" value="unarchive" /><input type="hidden" name="back" value="/messages?v=archived" />
          <button className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold text-muted hover:bg-bg-soft" aria-label={`Move ${name} back to your chats`}>Unarchive</button>
        </form>
      )}
    </li>
  );
}

function LinkedRow({ t, quick = false, calls = false }: { t: Linked; quick?: boolean; calls?: boolean }) {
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
      {/* One button (Call when calls are on, else Message), so the name keeps its room on a phone. Manager's Pizza chats
          are with a branch team, not one person, so they have no FLAME PH chat to open. */}
      {quick && isLinkSource(t.source) && t.source !== "managerspizza" && isLinkRef(t.ref) && (calls
        ? <Link href={partnerLinkPath(t.source, t.ref, true)} data-partner-call aria-label={`Call ${name} on FLAME PH`} title="Call on FLAME PH"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-lg text-primary hover:bg-bg-soft">📞</Link>
        : <Link href={partnerLinkPath(t.source, t.ref)} data-partner-message aria-label={`Message ${name} on FLAME PH`} title="Message on FLAME PH"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-lg hover:bg-bg-soft">💬</Link>)}
      <form action={hideLinkedThread} className="shrink-0 pr-2">
        <input type="hidden" name="id" value={t.id} />
        <button type="submit" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 text-xs font-semibold text-muted hover:bg-bg-soft"
          aria-label={`Hide ${name} from this list`}>Hide</button>
      </form>
    </li>
  );
}
