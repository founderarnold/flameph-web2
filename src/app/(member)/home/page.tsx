import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { accountVerificationStatus } from "@/lib/account-verification";
import { DONE_TEXT, type FeedDone } from "@/lib/member-shell";
import { latestFeedAt, unreadMessages } from "@/lib/member-shell-data";
import { recordsWaiting } from "@/lib/records-server";
import { LevelUp } from "@/components/home/LevelUp";
import { DiscoverFlame } from "@/components/home/DiscoverFlame";
import { levelUpTasks, manilaDayStart, ONCE_TASKS } from "@/lib/home-progress";
import { pointLevel } from "@/lib/ecosystem-points";
import { Suspense } from "react";
import { HomeNews, HomeNewsSkeleton } from "@/components/home/HomeNews";
import { BizTips } from "@/components/home/BizTips";
import { HomeReach } from "@/components/community/HomeReach";
import { HomeHello } from "@/components/home/HomeHello";
import { tipOfTheDay } from "@/lib/biz-tips";
import { HomeComposer } from "@/components/home/HomeComposer";
import { HomeStories, loadStoryGroups } from "@/components/home/HomeStories";
import { EcosystemUpdates } from "@/components/home/EcosystemUpdates";
import { HomeVideos, HomeVideosSkeleton } from "@/components/home/HomeVideos";
import { MsmeOfTheDay } from "@/components/home/MsmeOfTheDay";
import { mediaUrl } from "@/lib/content";
import { Notice, buttonClass } from "@/components/ui";
import { SuggestedMemberCard } from "@/components/shell/MemberCard";
import { followingIds, suggestedPeople } from "@/lib/suggestions";
import { blockedIds, friendLists, mutedIds } from "@/lib/people";
import { memberCompletion } from "@/lib/profile-completion";
import { isMemberType, MEMBER_TYPES, type MemberType } from "@/lib/investor";
import { MEMBER_TYPE_GUIDES } from "@/lib/member-type-guides";
import { FeedFocus } from "@/components/shell/FeedFocus";
import { decodeCursor, feedFilters } from "@/lib/feed-rules";
import { activityCards, feedPosts, groupTags, investorLabels, mergeFeed, pageWindow, postExtras, statsOf } from "@/lib/feed-data";
import { PostCard } from "@/components/feed/PostCard";
import { ActivityCard } from "@/components/feed/ActivityCard";
import { FeedFilters } from "@/components/feed/FeedFilters";

export const metadata = { title: "Home" };

/** How many of the newest posts show right under the hero. */
const NEW_POSTS = 3;

type SP = { done?: string; focus?: string; before?: string; industry?: string; chapter?: string; who?: string };

/** The Home feed: the member's landing screen and where every finished action returns. */
type Pic = Record<string, unknown> | null | undefined;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
function myPicture(profile: Pic, business: Pic): string | null {
  const photos = Array.isArray(business?.photos) ? business.photos : [];
  for (const v of [profile?.avatar_path, profile?.avatar_url, business?.logo_url, photos[0]]) {
    const path = str(v);
    if (path && (path.startsWith("https://") || !path.includes("://"))) return mediaUrl(path);
  }
  return null;
}

export default async function HomeFeed({ searchParams }: { searchParams: Promise<SP> }) {
  const { supabase, user } = await requireUser("/home");
  const sp = await searchParams;
  const done = sp.done && sp.done in DONE_TEXT ? (sp.done as FeedDone) : null;
  const cursor = decodeCursor(sp.before);

  const [{ data: p }, { data: biz }, { data: verificationData }, { data: chapterRows }, following, latest] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("businesses").select("*").eq("owner_id", user.id).limit(1).maybeSingle(),
    supabase.rpc("account_verification_status"),
    supabase.from("chapters").select("id, name").eq("published", true).order("name").limit(200),
    followingIds(supabase, user.id),
    latestFeedAt(),
  ]);
  const firstPage = !cursor;
  // "My FLAME PH" and "Level up" (owner, 22 Dec 2026): points, this week's and today's point events, the one-time
  // rewards already earned, and requests waiting. First page only; before 0059/0061 the events table is empty or missing.
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const [unread, requestsWaiting, ptsRes, weekRes, onceRes] = await Promise.all([
    unreadMessages(),
    firstPage ? recordsWaiting(supabase, user.id) : 0,
    firstPage ? supabase.rpc("member_points") : null,
    firstPage ? supabase.from("ecosystem_point_events").select("event_type, points, created_at").eq("user_id", user.id).eq("status", "counted").gte("created_at", weekAgo).limit(500) : null,
    firstPage ? supabase.from("ecosystem_point_events").select("event_type").eq("user_id", user.id).eq("status", "counted").in("event_type", ONCE_TASKS.map((t) => t.type)).limit(20) : null,
  ]);
  const [muted, blocked, friends, notices] = await Promise.all([
    mutedIds(supabase, user.id), blockedIds(supabase, user.id), friendLists(supabase, user.id),
    supabase.rpc("my_moderation_notices").then((r) => (r.error ? [] : (r.data ?? []) as { created_at: string }[])),
  ]);
  const recentNotices = notices.filter((n) => Date.now() - new Date(n.created_at).getTime() < 14 * 86400000).length;
  const chapters = (chapterRows ?? []) as { id: string; name: string }[];
  const filters = feedFilters(sp, chapters.map((c) => c.id));

  // 1. Profile completion meter with the exact next steps. Shown until everything is done (first page only).
  const verification = accountVerificationStatus(verificationData, user);
  const meter = memberCompletion({ profile: p, business: biz, follows: following.size, emailVerified: verification.email_verified });
  const firstRun = p && "onboarded_at" in p && !p.onboarded_at; // false until the 0016 database update is run

  // 2. Members to connect with: same city, chapter, people you both know, the member's industries, province and groups.
  //    Never someone already followed, a Friend, a pending request, muted or blocked.
  const exclude = new Set([...following, ...muted, ...blocked, ...friends.friends, ...friends.sent, ...friends.received]);
  const suggested = firstPage && !filters.industry && !filters.chapter && !filters.following
    ? await suggestedPeople(supabase, user.id, { industries: p?.industries, chapter_id: p?.chapter_id, province: biz?.province ?? p?.province, sector: biz?.sector }, 8, { exclude })
    : [];

  // 3. The feed: one page of member posts (PAGE_SIZE), with the ecosystem activity from the same stretch of time.
  const q = { cursor, ...filters, followIds: following, muted };
  const viewer = { id: user.id, province: biz?.province ?? p?.province, sector: biz?.sector, stage: p?.business_stage, chapter_id: p?.chapter_id, industries: p?.industries };
  const page = await feedPosts(supabase, q);
  const [cards, extras] = await Promise.all([
    activityCards(supabase, viewer, q, pageWindow(cursor?.at ?? null, page.posts, Boolean(page.next))),
    postExtras(supabase, page.posts.map((x) => x.id)),
  ]);
  const [groups, labels] = await Promise.all([groupTags(supabase, page.posts), investorLabels(supabase, [...page.posts, ...[...extras.comments.values()].flat()])]);
  // New posts right under the hero (owner, 22 Dec 2026): the newest member posts, the member's own included, so nobody
  // has to scroll past the extras to see what is new. Only on the plain first page; the feed below skips them.
  const topPosts = firstPage && !filters.industry && !filters.chapter && !filters.following ? page.posts.slice(0, NEW_POSTS) : [];
  const onTop = new Set(topPosts.map((x) => x.id));
  const entries = mergeFeed(page.posts.filter((x) => !onTop.has(x.id)), cards);

  const keep = new URLSearchParams();
  if (filters.industry) keep.set("industry", filters.industry);
  if (filters.chapter) keep.set("chapter", filters.chapter);
  if (filters.following) keep.set("who", "following");
  const here = `/home${keep.size || sp.before ? `?${new URLSearchParams({ ...Object.fromEntries(keep), ...(sp.before ? { before: sp.before } : {}) })}` : ""}`;
  const older = page.next ? `/home?${new URLSearchParams({ ...Object.fromEntries(keep), before: page.next })}` : null;
  const filterName = [filters.industry, chapters.find((c) => c.id === filters.chapter)?.name, filters.following && "people you follow"].filter(Boolean).join(" · ");

  const first = (p?.full_name ?? "").trim().split(/\s+/)[0];

  // Home extras (owner, 14 Dec 2026): greeting with quick actions, Negosyo News & Biz Updates with pictures, and
  // Negosyo Smarts (tips, trivia, lessons from global brands). First page, and not while a feed filter is on.
  const showExtras = firstPage && !filterName;
  const stories = firstPage ? await loadStoryGroups(supabase, user.id, new Set([...muted, ...blocked])) : [];
  // The member's own picture (owner, 16 Dec 2026): profile photo, else their business logo, else a business photo;
  // initials only when they have none.
  const me = { name: (p?.full_name ?? "").trim(), avatar: myPicture(p, biz) };
  const ptsRow = (Array.isArray(ptsRes?.data) ? ptsRes.data[0] : ptsRes?.data) as { earned?: number; balance?: number } | null | undefined;
  const earned = Number(ptsRow?.earned ?? 0), balance = Number(ptsRow?.balance ?? earned);
  const weekRows = (weekRes?.error ? [] : weekRes?.data ?? []) as { event_type: string; points: number; created_at: string }[];
  const dayStart = Date.parse(manilaDayStart());
  const today: Record<string, number> = {};
  for (const r of weekRows) if (Date.parse(r.created_at) >= dayStart) today[r.event_type] = (today[r.event_type] ?? 0) + 1;
  const week = weekRows.reduce((sum, r) => sum + Number(r.points || 0), 0);
  const once = new Set(((onceRes?.error ? [] : onceRes?.data ?? []) as { event_type: string }[]).map((r) => r.event_type));
  const plan = levelUpTasks({ today, once });
  const guideType: MemberType | null = p && isMemberType(p.member_type) ? p.member_type : null;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <FeedFocus focus={sp.focus} latest={latest} />
      <h1 className="sr-only">Home feed</h1>
      {done && (
        // Stays in view while the feed scrolls to the result.
        <div role="status" className="sticky top-16 z-30 rounded-xl shadow-md"><Notice tone="ok">{DONE_TEXT[done]}</Notice></div>
      )}

      {/* Like Facebook's home (owner, 16 Dec 2026): "What's on your mind?" with a photo button, then Stories. */}
      {firstPage && <HomeComposer name={me.name} avatar={me.avatar} />}
      {firstPage && <HomeStories me={me} groups={stories} />}

      {firstPage && <HomeHello first={first} name={me.name} avatar={me.avatar} earned={earned} balance={balance} week={week} unread={unread} requests={requestsWaiting} friendRequests={friends.received.length} />}

      {topPosts.length > 0 && (
        <section aria-labelledby="feed-new-h" data-home="new-posts" className="scroll-mt-24">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="feed-new-h" className="text-lg font-bold">New posts</h2>
            <Link href="#feed-stream" className="inline-flex min-h-12 items-center text-sm font-semibold text-primary underline">See more posts</Link>
          </div>
          <p className="text-sm text-muted">The newest from members and from you</p>
          <ul className="mt-3 space-y-3" aria-label="New posts">
            {topPosts.map((post) => (
              <li key={post.id}>
                <PostCard post={post} stats={statsOf(extras.stats, post.id)} comments={extras.comments.get(post.id) ?? []} viewerId={user.id} back={here} group={post.group_id ? groups.get(post.group_id) : null} labels={labels} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {firstPage && <LevelUp next={pointLevel(earned).next} {...plan} meter={meter} />}

      {firstPage && firstRun && (
        <section aria-labelledby="feed-welcome" className="card border-primary/30 bg-primary-soft p-4 sm:p-5">
          <h2 id="feed-welcome" className="text-lg font-bold">{first ? `Welcome, ${first}!` : "Welcome to FLAME PH!"} Let&apos;s set you up</h2>
          <p className="mt-1 text-sm">Four quick steps: your industries, your chapter, members to follow, and your profile.</p>
          <Link href="/welcome" className={`${buttonClass({ variant: "primary" })} mt-3`}>Start setup</Link>
        </section>
      )}

      {showExtras && (
        <Suspense fallback={<HomeNewsSkeleton />}>
          <HomeNews supabase={supabase} />
        </Suspense>
      )}

      {showExtras && <BizTips start={tipOfTheDay()} />}

      {showExtras && <HomeReach />}

      {firstPage && guideType && guideType !== "business" && (
        <Link href="/account/profile#guide" data-feed="type-guide" className="card flex min-h-14 items-center justify-between gap-3 p-4">
          <span><span className="block font-bold">{MEMBER_TYPE_GUIDES[guideType].title}</span><span className="block text-sm text-muted">Your next steps as: {MEMBER_TYPES[guideType].label}</span></span>
          <span aria-hidden className="text-primary">→</span>
        </Link>
      )}

      {firstPage && recentNotices > 0 && (
        <Link href="/account/notices" data-feed="moderation-notice" className="card flex min-h-14 items-center justify-between gap-3 border-warn/40 bg-warn-soft p-4">
          <span><span className="block font-bold">You have a notice from FLAME PH moderators</span><span className="block text-sm text-muted">See what happened and appeal if you disagree</span></span>
          <span aria-hidden className="text-primary">→</span>
        </Link>
      )}

      {firstPage && friends.received.length > 0 && (
        <Link href="/friends#requests" data-feed="friend-requests" className="card flex min-h-14 items-center justify-between gap-3 border-primary/30 bg-primary-soft p-4">
          <span><span className="block font-bold">{friends.received.length} Friend request{friends.received.length === 1 ? "" : "s"}</span><span className="block text-sm text-muted">Accept or decline in Friends</span></span>
          <span aria-hidden className="text-primary">→</span>
        </Link>
      )}

      {/* Owner, 16 Dec 2026: ecosystem updates, tips and flagship programs, FLAME PH videos, and the MSME of the Day
          (changes every 8 hours), all before Members to connect with. */}
      {/* Discover FLAME PH sits right before the Ecosystem Updates (owner, 22 Dec 2026). */}
      {firstPage && <DiscoverFlame earned={earned} />}
      {showExtras && <EcosystemUpdates />}
      {showExtras && (
        <Suspense fallback={<HomeVideosSkeleton />}>
          <HomeVideos />
        </Suspense>
      )}
      {showExtras && (
        <Suspense fallback={null}>
          <MsmeOfTheDay supabase={supabase} />
        </Suspense>
      )}

      {suggested.length > 0 && (
        <section aria-labelledby="feed-suggested">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="feed-suggested" className="text-lg font-bold">Members to connect with</h2>
            <Link href="/members" className="text-sm font-semibold text-primary underline">See all</Link>
          </div>
          <ul className="-mx-4 mt-3 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {suggested.map((b) => (
              <li key={b.id} className="w-40 shrink-0 snap-start"><SuggestedMemberCard b={b} following={false} back="/home" /></li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="feed-stream-h" id="feed-stream" className="scroll-mt-24">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="feed-stream-h" className="text-lg font-bold">{cursor ? "Older posts" : topPosts.length ? "More for you" : "Latest for you"}</h2>
          {cursor && <Link href={keep.size ? `/home?${keep}` : "/home"} className="text-sm font-semibold text-primary underline">Back to newest</Link>}
        </div>
        <div className="mt-3"><FeedFilters industry={filters.industry} chapter={filters.chapter} following={filters.following} chapters={chapters} myChapter={p?.chapter_id} /></div>
        {filterName && <p className="mt-2 text-sm text-muted" role="status">Showing posts and activity for: <strong className="text-fg">{filterName}</strong></p>}
        {!page.available && (
          <p className="mt-3 rounded-2xl border border-dashed border-line p-4 text-sm text-muted">Member posts open after FLAME PH finishes a database update. Your feed shows group orders, opportunities, events and Negosyo News meanwhile.</p>
        )}
        {entries.length === 0 && topPosts.length > 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line p-4 text-sm text-muted">You&apos;re all caught up. The newest posts are at the top of Home.</p>
        ) : entries.length === 0 ? (
          <div className="card mt-3 p-5">
            <p className="font-semibold">{filterName ? "Nothing here yet for this filter." : "Nothing new yet."}</p>
            <p className="mt-1 text-sm text-muted">Be the first to post{filters.industry ? ` in ${filters.industry}` : ""}.</p>
            <Link href={`/new-post${filters.industry ? `?industry=${encodeURIComponent(filters.industry)}` : ""}`} className={`${buttonClass({ variant: "primary" })} mt-3`}>Write a post</Link>
          </div>
        ) : (
          <ul className="mt-3 space-y-3" aria-label="Feed">
            {entries.map((e) => (
              <li key={e.type === "post" ? e.post.id : e.card.id}>
                {e.type === "post"
                  ? <PostCard post={e.post} stats={statsOf(extras.stats, e.post.id)} comments={extras.comments.get(e.post.id) ?? []} viewerId={user.id} back={here} group={e.post.group_id ? groups.get(e.post.group_id) : null} labels={labels} />
                  : <ActivityCard card={e.card} back={`${here}${here.includes("?") ? "&" : "?"}focus=${e.card.id}`} />}
              </li>
            ))}
          </ul>
        )}
        {older && <Link href={older} className={`${buttonClass({ variant: "outline", block: true })} mt-4`} rel="next">Show older posts</Link>}
      </section>
    </div>
  );
}
