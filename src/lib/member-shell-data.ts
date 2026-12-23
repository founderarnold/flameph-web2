import "server-only";
import { cache } from "react";
import { getSession, isStaffRole } from "@/lib/auth";
import { list, mediaUrl } from "@/lib/content";
import { roleLinks, type MenuMember } from "@/lib/mobile-menu";
import { recordsWaiting } from "@/lib/records-server";
import { mySignups } from "@/lib/role-signups-server";
import { signupKeys } from "@/lib/role-signups";
import { shellFacts, type ShellFacts } from "@/lib/member-shell-cache";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { unreadChatTotal, type ConvLite } from "@/lib/unread-count";
import { isChatSource } from "@/lib/linked-threads";
import type { SupabaseClient } from "@supabase/supabase-js";

/** The signed-in member for the shell, once per request (the layout and the page share it). */
export const shellSession = cache(getSession);

// Each reader below runs once per request even when the layout and the page both ask (navigation Phase 9: the Home page
// asked for latestFeedAt a second time).

/**
 * The top-bar Messages number: chats with something new, by the same rule as the Messages list (src/lib/unread-count.ts),
 * so a chat you have read or answered never keeps the number up. Counts chats, not single messages, like the list's
 * Unread chip. Plus chats on MarketplacePH, Manager's Pizza and NegosyoDepot with unread messages (0067), unless the "one
 * inbox" switch is off (0073). Business chats answered from the Team inbox are counted there, not here.
 */
export const unreadMessages = cache(async (): Promise<number> => {
  const { supabase, user } = await shellSession();
  if (!supabase || !user) return 0;
  return unreadChatsFor(supabase, user.id, () => myChatSwitches(supabase, user.id));
});

/** The same number for any member (also used with the server key for the other sites' "All chats" link). */
export async function unreadChatsFor(
  db: SupabaseClient, userId: string, switches: () => Promise<{ on: { team: boolean; hub: boolean } }>,
): Promise<number> {
  const [own, linked, sw] = await Promise.all([
    // Only chats whose newest message is from the other side can be unread. Newest first; 300 is far more than anyone keeps unread.
    db.from("conversations").select("*")
      .or(`member_a.eq.${userId},member_b.eq.${userId}`).not("last_message_at", "is", null).neq("last_sender_id", userId)
      .order("last_message_at", { ascending: false }).limit(300),
    db.from("linked_threads").select("source, unread").eq("user_id", userId).is("hidden_at", null).gt("unread", 0).limit(300),
    switches(),
  ]);
  const convs = (own.error ? [] : own.data ?? []) as ConvLite[];
  const others = (linked.error ? [] : linked.data ?? []) as { source: string; unread: number }[];
  return unreadChatTotal(convs, others.filter((t) => isChatSource(t.source)).map((t) => t.unread), userId, sw.on);
}

/**
 * Business inbox count (top-bar Inbox icon): new leads and quote requests, Friend requests waiting for an answer, and
 * member requests and transaction records waiting for this member (0 before the 0022 update), and unread notices
 * (application decisions, workshop and sponsor updates, admin alerts) since 14 Dec 2026, so they are noticed too.
 */
export const inboxCount = cache(async (): Promise<number> => {
  const { supabase, user } = await shellSession();
  if (!supabase || !user) return 0;
  const [leads, requests, records, notes] = await Promise.all([
    supabase.from("business_inquiries").select("id", { count: "exact", head: true }).eq("owner_id", user.id).eq("status", "new"),
    supabase.from("friendships").select("requester_id", { count: "exact", head: true }).eq("addressee_id", user.id).eq("status", "pending"),
    recordsWaiting(supabase, user.id),
    supabase.from("member_notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("read_at", null),
  ]);
  return (leads.count ?? 0) + (requests.error ? 0 : requests.count ?? 0) + records + (notes.error ? 0 : notes.count ?? 0);
});

type Stamp = { created_at?: string | null; published_at?: string | null };

/** Time of the newest item in the feed. The Home button shows a dot when it is newer than what this phone last saw. */
export const latestFeedAt = cache(async (): Promise<string | null> => {
  const { supabase, user } = await shellSession();
  const [opps, deals, posts, member] = await Promise.all([
    list<Stamp>({ table: "opportunities", select: "created_at", filters: { published: true }, order: "created_at", limit: 1 }),
    list<Stamp>({ table: "deals", select: "created_at", filters: { published: true }, order: "created_at", limit: 1 }),
    list<Stamp>({ table: "posts", select: "published_at", filters: { published: true }, order: "published_at", limit: 1 }),
    // The newest member post by someone else. One row; empty until the 0017 database update is run.
    supabase && user
      ? supabase.from("feed_posts").select("created_at").eq("status", "published").neq("author_id", user.id).order("created_at", { ascending: false }).limit(1)
      : Promise.resolve({ data: [] as Stamp[] }),
  ]);
  const newest = ((member as { data: Stamp[] | null }).data ?? [])[0]?.created_at;
  const times = [opps[0]?.created_at, deals[0]?.created_at, posts[0]?.published_at, newest].filter(Boolean).map((t) => new Date(t as string).getTime()).filter((n) => !Number.isNaN(n));
  return times.length ? new Date(Math.max(...times)).toISOString() : null;
});

/** The same facts read with the member's own session, as before Phase 9: used when the server key is missing (a local copy). */
async function factsFromSession(): Promise<ShellFacts | null> {
  const { supabase, user } = await shellSession();
  if (!supabase || !user) return null;
  const [profile, partner, vetted, owned, signups] = await Promise.all([
    supabase.from("profiles").select("full_name, avatar_path, tier, email_verified_at, member_code").eq("id", user.id).maybeSingle(),
    supabase.from("partner_profiles").select("status, categories").eq("user_id", user.id).maybeSingle(),
    supabase.rpc("is_vetted", { uid: user.id }),
    // My Workspaces (Phase 5): MSME brand owners own at least one business. RLS lets a member count only their own rows.
    supabase.from("businesses").select("id", { count: "exact", head: true }).eq("owner_id", user.id),
    mySignups(user.id, user.email ?? null, !!user.email_confirmed_at).catch(() => []),
  ]);
  return {
    profile: (profile.data ?? null) as ShellFacts["profile"],
    partner: (partner.error ? null : partner.data ?? null) as ShellFacts["partner"],
    ownsBusiness: !owned.error && (owned.count ?? 0) > 0,
    vetted: !vetted.error && vetted.data === true,
    signups: signupKeys(signups),
  };
}

/**
 * What the phone menu shows about the member: name, photo, tier, what is verified, and the dashboards their roles open
 * (My Workspaces). Made with the page (in parallel with the counts above), so opening the menu needs no database call.
 * Navigation Phase 9: the slow-changing facts come from a 60-second store per member (src/lib/member-shell-cache.ts),
 * so most pages make no read for them at all; roles still come fresh from the sign-in check on every page.
 * Missing profile details never break the menu (mobile menu Phase 4, 1 Dec 2026): the name falls back to the email,
 * the photo to initials, the tier to Free, and the menu offers "Finish your profile". Nothing here writes anything.
 */
export const menuMember = cache(async (): Promise<MenuMember | null> => {
  const { supabase, user, roles } = await shellSession();
  if (!supabase || !user) return null;
  const facts = (await shellFacts(user.id, user.email ?? null, !!user.email_confirmed_at)) ?? (await factsFromSession());
  if (!facts) return null;
  const p = facts.profile ?? {} as Partial<NonNullable<ShellFacts["profile"]>>;
  const tier = (p.tier || "free").replace(/^\w/, (c) => c.toUpperCase());
  const accredited = facts.partner?.status === "accredited";
  const categories = accredited ? facts.partner?.categories ?? [] : [];
  const name = p.full_name?.trim();
  return {
    name: name || (user.email ?? "Member").split("@")[0],
    avatar: p.avatar_path ? mediaUrl(p.avatar_path) ?? null : null,
    tier,
    staff: isStaffRole(roles),
    roleLinks: roleLinks({ roles, accredited, categories, ownsBusiness: facts.ownsBusiness, signups: facts.signups }),
    verified: facts.vetted ? "business" : p.email_verified_at ? "email" : null,
    profileIncomplete: !facts.profile || !name || !p.avatar_path,
    code: p.member_code ?? null,
  };
});
