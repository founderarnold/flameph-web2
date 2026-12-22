import Link from "next/link";
import { investorProfiles } from "@/lib/feed-data";
import { InvestorBadge } from "@/components/feed/PostCard";
import type { InvestorLabel } from "@/lib/investor";
import { MEMBER_TYPE_TAGS, isMemberType } from "@/lib/investor";
import { requireUser } from "@/lib/auth";
import { Avatar, Notice } from "@/components/ui";
import { FollowButton } from "@/components/shell/FollowButton";
import { removeFriend, setBlock, setMute } from "@/app/account/people-actions";
import { startConversation } from "@/app/account/message-actions";
import { blockedIds, friendLists, memberCards, mutedIds, type MemberCard } from "@/lib/people";
import { cardDetails, followingIds, suggestedPeople } from "@/lib/suggestions";
import { followerIds, memberPhotos, mutualFriends } from "@/lib/business-card";
import { cardHref } from "@/lib/card-links";
import { noteText } from "@/lib/people-rules";
import { FRIEND_TABS, countLabel, isFriendTab, type FriendState, type FriendTab } from "@/lib/people-ui";
import { DeleteRequest, FriendButton, PersonTile, type TilePerson } from "@/components/people/PersonTile";
import { DismissableItem, RemoveSuggestion } from "@/components/people/Dismiss";

export const metadata = { title: "Friends" };

const BACK = "/friends";
const btn = "btn min-h-11 px-3 text-sm";
const GRID = "grid gap-3 sm:grid-cols-3 lg:grid-cols-4";

// Old list rows, kept for Muted and Blocked (rarely used, so a plain list is enough).
function Person({ c, children, investor }: { c: MemberCard | undefined; children: React.ReactNode; investor?: InvestorLabel }) {
  const name = c?.name ?? "FLAME PH member";
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <Avatar name={name} size={36} />
        <div className="min-w-0">
          {c?.id ? <Link href={cardHref(c.id)} className="block truncate font-semibold hover:underline">{name}</Link> : <span className="block truncate font-semibold">{name}</span>}
          <span className="block truncate text-xs text-muted">{[c?.sector, c?.city].filter(Boolean).join(" · ")}</span>
          {investor && <InvestorBadge label={investor} />}
        </div>
      </div>
      <div className="flex shrink-0 gap-2">{children}</div>
    </li>
  );
}

function One({ action, id, name, label, aria, extra, primary, back = BACK }: { action: (fd: FormData) => Promise<void>; id: string; name: string; label: string; aria: string; extra?: Record<string, string>; primary?: boolean; back?: string }) {
  return (
    <form action={action}>
      <input type="hidden" name="member_id" value={id} />
      <input type="hidden" name="back" value={back} />
      {Object.entries(extra ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button className={`${btn} w-full ${primary ? "btn-primary" : "btn-outline"}`} aria-label={`${aria} ${name}`}>{label}</button>
    </form>
  );
}

function Block({ id, title, count, children, empty }: { id: string; title: string; count: number; children: React.ReactNode; empty: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="card scroll-mt-24 p-4">
      <h2 id={`${id}-h`} className="text-lg font-bold">{title} <span className="text-muted">({count})</span></h2>
      {count === 0 ? <p className="mt-2 text-sm text-muted">{empty}</p> : <ul className="divide-y divide-line">{children}</ul>}
    </section>
  );
}

/** A titled grid of people, with an optional "See all" link (Facebook Friends home). */
function Section({ id, title, count, seeAll, empty, children }: { id: string; title: string; count?: number; seeAll?: string; empty: React.ReactNode; children: React.ReactNode[] }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id={`${id}-h`} className="text-xl font-bold">{title}{typeof count === "number" && count > 0 && <span className="ml-1.5 text-base font-semibold text-flame-strong">{count}</span>}</h2>
        {seeAll && <Link href={seeAll} className="min-h-11 content-center text-sm font-semibold text-primary hover:underline">See all</Link>}
      </div>
      {children.length === 0 ? <p className="card p-4 text-sm text-muted">{empty}</p> : <ul className={GRID}>{children}</ul>}
    </section>
  );
}

const TAB_ICONS: Record<FriendTab, string> = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  requests: "M15 19a6 6 0 0 0-12 0M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17 8l2 2 4-4",
  suggestions: "M15 19a6 6 0 0 0-12 0M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M16 11h6",
  all: "M17 19a5 5 0 0 0-10 0M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 19a4 4 0 0 0-4-4M2 19a4 4 0 0 1 4-4",
  followers: "M15 19a6 6 0 0 0-12 0M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM18 14l3-3-3-3",
  following: "M15 19a6 6 0 0 0-12 0M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM20 11h-5M17 8l3 3-3 3",
  privacy: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
};

/**
 * Friends, laid out like the Facebook Friends page members already use: Friend requests (Confirm / Delete), People you
 * may know (Add friend / Remove), All friends, and kept apart from them, Followers and Following. Friend = two-way, both
 * agree, you see each other's Friend-only posts. Follow = one-way, no approval, you see their public posts. Every photo
 * and name opens the member's business card (/card/<id>).
 */
export default async function FriendsPage({ searchParams }: { searchParams: Promise<{ note?: string; tab?: string; q?: string }> }) {
  const { supabase, user } = await requireUser(BACK);
  const sp = await searchParams;
  const tab: FriendTab = isFriendTab(sp.tab) ? sp.tab : "home";
  const q = (sp.q ?? "").trim().toLowerCase().slice(0, 60);
  const wantSuggestions = tab === "home" || tab === "suggestions";
  const limit = tab === "home" ? 8 : 24;
  // Speed (22 Dec 2026): the ranked suggestions are read at the same time as the lists, not after them. Only their ids
  // are needed here; names and photos come in the one read below, with everyone else on this tab.
  const [lists, following, followers, muted, blocked, { data: me }, ranked] = await Promise.all([
    friendLists(supabase, user.id), followingIds(supabase, user.id), followerIds(supabase, user.id), mutedIds(supabase, user.id), blockedIds(supabase, user.id),
    supabase.from("profiles").select("avatar_path, industries, chapter_id, province").eq("id", user.id).maybeSingle(),
    wantSuggestions ? supabase.rpc("suggest_members", { max_rows: 50 }) : Promise.resolve({ data: null, error: null }),
  ]);
  const friendOf = new Map<string, FriendState>([
    ...lists.friends.map((id) => [id, "friends"] as const), ...lists.sent.map((id) => [id, "sent"] as const), ...lists.received.map((id) => [id, "received"] as const),
  ]);
  const exclude = new Set([...following, ...muted, ...blocked, ...friendOf.keys()]);
  const rankedIds = ((ranked.error ? [] : ranked.data ?? []) as { user_id: string }[]).map((r) => r.user_id)
    .filter((id) => id !== user.id && !exclude.has(id)).slice(0, limit);
  // Nobody ranked (or before the 0023 update): the older published-business suggestions, as before.
  const suggested: { owner_id: string }[] = !wantSuggestions ? []
    : rankedIds.length ? rankedIds.map((owner_id) => ({ owner_id }))
    : await suggestedPeople(supabase, user.id, { industries: me?.industries as string[] | null, chapter_id: me?.chapter_id as string | null, province: me?.province as string | null }, limit, { exclude });
  const followerList = [...followers].slice(0, 100);
  const followList = [...following].slice(0, 100);

  // Who this tab shows, so names, photos and mutual friends are read once, for those people only.
  const shown: string[] = tab === "home" ? [...lists.received.slice(0, 8), ...suggested.map((s) => s.owner_id)]
    : tab === "requests" ? [...lists.received, ...lists.sent]
    : tab === "suggestions" ? suggested.map((s) => s.owner_id)
    : tab === "all" ? lists.friends
    : tab === "followers" ? followerList
    : tab === "following" ? followList
    : [...muted];
  const ids = [...new Set(shown)].slice(0, 100);
  const [basic, more, photos, mutual, investors] = await Promise.all([
    memberCards(supabase, ids), cardDetails(supabase, ids), memberPhotos(supabase, ids), mutualFriends(supabase, ids), investorProfiles(supabase, ids),
  ]);
  const person = (id: string): TilePerson | null => {
    const v2 = more?.get(id);
    const c = basic.get(id);
    if (!v2 && !c) return null;
    const name = v2?.person_name ?? c?.name ?? "FLAME PH member";
    const business = v2?.business_name && v2.business_name !== name ? v2.business_name : null;
    const place = [v2?.city ?? c?.city, v2?.province ?? c?.province].filter(Boolean).join(", ");
    const type = isMemberType(v2?.member_type) ? MEMBER_TYPE_TAGS[v2.member_type].tag : null;
    return { id, name, photo: photos.get(id) ?? null, sub: [business ?? v2?.subsector ?? v2?.sector ?? c?.sector, place].filter(Boolean).join(" · ") || null,
      mutual: mutual.get(id) ?? null, friend: friendOf.get(id) ?? "none", following: following.has(id), followsYou: followers.has(id), tag: type, verified: v2?.verified };
  };
  const people = (list: string[]) => list.map(person).filter((p): p is TilePerson => Boolean(p))
    .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.sub ?? "").toLowerCase().includes(q));

  // Muted and Blocked keep the earlier list (blocked members aren't returned by member_cards, so names come from their business).
  const blockedList = [...blocked].slice(0, 50);
  const { data: blockedBiz } = tab === "privacy" && blockedList.length
    ? await supabase.from("businesses").select("owner_id, name, slug, sector, city").in("owner_id", blockedList).limit(50)
    : { data: [] };
  const blockedCards = new Map((blockedBiz ?? []).map((b) => [b.owner_id as string, { id: b.owner_id, name: b.name, slug: null, sector: b.sector, city: b.city, province: null, chapter_id: null } as MemberCard]));
  const note = noteText(sp.note);
  const back = tab === "home" ? BACK : `${BACK}?tab=${tab}`;
  const counts: Partial<Record<FriendTab, number>> = { requests: lists.received.length, all: lists.friends.length, followers: followers.size, following: following.size };
  const tabHref = (t: FriendTab) => (t === "home" ? BACK : `${BACK}?tab=${t}`);

  const requestTiles = (list: string[]) => people(list).map((p) => (
    <li key={p.id} className="min-w-0"><PersonTile p={p}><FriendButton p={p} back={back} /><DeleteRequest p={p} back={back} /></PersonTile></li>
  ));
  const suggestionTiles = suggested.map((s) => person(s.owner_id)).filter((p): p is TilePerson => Boolean(p)).map((p) => (
    <DismissableItem key={p.id} id={p.id} className="min-w-0"><PersonTile p={p}><FriendButton p={p} back={back} /><RemoveSuggestion name={p.name} /></PersonTile></DismissableItem>
  ));

  return (
    <div className="mx-auto max-w-6xl lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8">
      {/* Left menu on a laptop, like Facebook Friends. On a phone the same choices are a row of buttons under the title. */}
      <aside className="hidden lg:block">
        <div className="sticky top-24 space-y-2">
          <h1 className="text-2xl font-extrabold">Friends</h1>
          <nav aria-label="Friends menu">
            <ul className="space-y-1">
              {FRIEND_TABS.map((t) => (
                <li key={t.key}>
                  <Link href={tabHref(t.key)} aria-current={tab === t.key ? "page" : undefined}
                    className={`flex min-h-12 items-center gap-3 rounded-xl px-3 font-semibold hover:bg-bg-warm ${tab === t.key ? "bg-primary-soft text-primary" : ""}`}>
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${tab === t.key ? "bg-primary text-primary-fg" : "bg-bg-warm"}`}>
                      <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={TAB_ICONS[t.key]} /></svg>
                    </span>
                    <span className="flex-1">{t.label}</span>
                    {counts[t.key] ? <span className="text-sm text-muted">{counts[t.key]}</span> : null}
                  </Link>
                </li>
              ))}
              <li><Link href="/members" className="flex min-h-12 items-center gap-3 rounded-xl px-3 font-semibold hover:bg-bg-warm">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-bg-warm"><svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg></span>
                Find members</Link></li>
            </ul>
          </nav>
        </div>
      </aside>

      <div className="min-w-0 space-y-5">
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <h1 className="text-2xl font-extrabold">Friends</h1>
          <Link href="/members" className="grid h-11 w-11 place-items-center rounded-full bg-bg-warm" aria-label="Find members">
            <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          </Link>
        </div>
        <nav aria-label="Friends menu" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden">
          {FRIEND_TABS.filter((t) => t.key !== "home" || tab !== "home").map((t) => (
            <Link key={t.key} href={tabHref(t.key)} aria-current={tab === t.key ? "page" : undefined}
              className={`chip min-h-11 shrink-0 content-center font-semibold ${tab === t.key ? "border-primary bg-primary-soft text-primary" : ""}`}>
              {t.short}{counts[t.key] ? ` · ${counts[t.key]}` : ""}
            </Link>
          ))}
        </nav>

        {note && <div role="status"><Notice tone="ok">{note}</Notice></div>}
        {!lists.available && <Notice tone="info">Friends open after FLAME PH finishes a database update. Follow works today.</Notice>}
        {me && !me.avatar_path && (
          <p className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-flame-soft p-3 text-sm">
            <span><strong>Add your photo</strong> so members recognise you, like on your other social media.</span>
            <Link href="/account/profile" className="btn btn-primary min-h-11 px-3 text-sm">Add photo</Link>
          </p>
        )}

        {tab === "home" && (
          <>
            <details className="card p-3 text-sm">
              <summary className="min-h-11 cursor-pointer content-center font-semibold">Friend or follower: what&apos;s the difference?</summary>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-muted">
                <li><strong className="text-fg">Friends</strong> is two-way: one asks, the other confirms. You see each other&apos;s Friends-only posts.</li>
                <li><strong className="text-fg">Followers</strong> is one-way, no approval: they see your public posts and updates. You don&apos;t have to follow back.</li>
                <li>Press anyone&apos;s photo or name to open their <strong className="text-fg">business card</strong>: business, badges, points and how to work together.</li>
              </ul>
            </details>
            <Section id="requests" title="Friend requests" count={lists.received.length} seeAll={lists.received.length > 8 ? tabHref("requests") : undefined} empty="No new Friend requests.">
              {requestTiles(lists.received.slice(0, 8))}
            </Section>
            <Section id="suggestions" title="People you may know" seeAll={tabHref("suggestions")} empty={<>No suggestions right now. <Link href="/members" className="font-semibold underline">Find members</Link> by industry, place or type.</>}>
              {suggestionTiles}
            </Section>
          </>
        )}

        {tab === "requests" && (
          <>
            <Section id="requests" title="Friend requests" count={lists.received.length} empty="No new Friend requests.">{requestTiles(lists.received)}</Section>
            {lists.sent.length > 0 && (
              <Section id="sent" title="Requests you sent" count={lists.sent.length} empty="">
                {people(lists.sent).map((p) => <li key={p.id} className="min-w-0"><PersonTile p={p}><FriendButton p={p} back={back} /></PersonTile></li>)}
              </Section>
            )}
          </>
        )}

        {tab === "suggestions" && (
          <Section id="suggestions" title="People you may know" empty={<>No suggestions right now. <Link href="/members" className="font-semibold underline">Find members</Link> by industry, place or type.</>}>
            {suggestionTiles}
          </Section>
        )}

        {(tab === "all" || tab === "followers" || tab === "following") && (
          <form role="search" className="flex gap-2">
            <input type="hidden" name="tab" value={tab} />
            <label htmlFor="fq" className="sr-only">Search by name, business or place</label>
            <input id="fq" name="q" defaultValue={sp.q ?? ""} placeholder="Search by name, business or place" className="input min-h-11 flex-1" />
            <button className="btn btn-outline min-h-11 px-4">Search</button>
          </form>
        )}

        {tab === "all" && (
          <Section id="friends" title="All friends" count={lists.friends.length}
            empty={<>No Friends yet. Press <strong>Add friend</strong> on <Link href={tabHref("suggestions")} className="font-semibold underline">People you may know</Link> or on anyone&apos;s business card.</>}>
            {people(lists.friends).map((p) => (
              <li key={p.id} className="min-w-0">
                <PersonTile p={p}>
                  <form action={startConversation}><input type="hidden" name="member_id" value={p.id} /><input type="hidden" name="back" value={back} />
                    <button className="btn btn-primary min-h-11 w-full px-3 text-sm font-semibold" aria-label={`Message ${p.name}`}>Message</button></form>
                  <One action={removeFriend} id={p.id} name={p.name} label="Unfriend" aria="Unfriend" extra={{ what: "unfriended" }} back={back} />
                </PersonTile>
              </li>
            ))}
          </Section>
        )}

        {tab === "followers" && (
          <>
            <p className="text-sm text-muted">{countLabel(followers.size, "member follows", "members follow")} you. They see your public posts; they aren&apos;t Friends unless you both agree.</p>
            <Section id="followers" title="Followers" count={followers.size} empty="No followers yet. Post updates and offers so members find your business.">
              {people(followerList).map((p) => (
                <li key={p.id} className="min-w-0">
                  <PersonTile p={p}>
                    <FollowButton memberId={p.id} following={following.has(p.id)} back={back} name={p.name} />
                    <FriendButton p={p} back={back} />
                  </PersonTile>
                </li>
              ))}
            </Section>
          </>
        )}

        {tab === "following" && (
          <>
            <p className="text-sm text-muted">You follow {countLabel(following.size, "member")}. You see their public posts in your feed; they don&apos;t have to follow you back.</p>
            <Section id="following" title="Following" count={following.size} empty={<>You don&apos;t follow anyone yet. <Link href="/members" className="font-semibold underline">Find members</Link> to follow.</>}>
              {people(followList).map((p) => (
                <li key={p.id} className="min-w-0">
                  <PersonTile p={p}>
                    <FollowButton memberId={p.id} following back={back} name={p.name} />
                    <FriendButton p={p} back={back} />
                  </PersonTile>
                </li>
              ))}
            </Section>
          </>
        )}

        {tab === "privacy" && (
          <>
            <Block id="muted" title="Muted" count={muted.size} empty="Nobody muted. Muting hides a member's posts from your feed without telling them.">
              {[...muted].slice(0, 100).map((id) => (
                <Person key={id} c={basic.get(id)} investor={investors.get(id)}>
                  <One action={setMute} id={id} name={basic.get(id)?.name ?? "this member"} label="Unmute" aria="Unmute" extra={{ on: "0" }} back={back} />
                </Person>
              ))}
            </Block>
            <Block id="blocked" title="Blocked" count={blocked.size} empty="Nobody blocked.">
              {blockedList.map((id) => (
                <Person key={id} c={blockedCards.get(id)}>
                  <One action={setBlock} id={id} name={blockedCards.get(id)?.name ?? "this member"} label="Unblock" aria="Unblock" extra={{ on: "0" }} back={back} />
                </Person>
              ))}
            </Block>
          </>
        )}
      </div>
    </div>
  );
}
