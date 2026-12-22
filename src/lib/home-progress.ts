// Signed-in Home, "My FLAME PH" and "Level up" (owner, 22 Dec 2026): show members their level, how many points to the
// next one, the setup steps they skipped and the everyday actions that still pay points today, so Home pulls them back
// into their own account. Pure rules, no imports, so tests can run them directly. Point amounts must match FLAME_POINTS
// in ecosystem-points.ts (database update 0061) and POINTS in growth.ts; a test checks both.

/** Everyday actions that pay points up to a daily limit (0061). type = ecosystem_point_events.event_type. */
export const DAILY_TASKS = [
  { key: "post", type: "post_created", points: 3, perDay: 3, label: "Post an update", help: "+2 more with a photo or video", href: "/new-post" },
  { key: "friend", type: "friend_added", points: 2, perDay: 5, label: "Add a friend", help: "When they accept", href: "/friends#suggestions" },
  { key: "follow", type: "following", points: 1, perDay: 5, label: "Follow a member", help: "Suppliers, buyers, mentors", href: "/members" },
  { key: "comment", type: "comment_given", points: 1, perDay: 5, label: "Comment on a post", help: "Help a fellow MSME", href: "/home#feed-stream" },
  { key: "share", type: "post_shared", points: 2, perDay: 5, label: "Share a post", help: "Spread a member's offer", href: "/home#feed-stream" },
  { key: "react", type: "reaction_given", points: 1, perDay: 5, label: "Like or love a post", help: "Cheer other members on", href: "/home#feed-stream" },
] as const;

/** Big one-time rewards (0061). Shown until the member has them. */
export const ONCE_TASKS = [
  { key: "profile", type: "member_profile_complete", points: 20, label: "Complete your profile", help: "Name, mobile, city, business stage and photo", href: "/account/profile" },
  { key: "business", type: "business_listed", points: 30, label: "List your business (free)", help: "Members and buyers find you in the directory", href: "/account/business" },
  { key: "store", type: "mph_store_opened", points: 50, label: "Open your MarketplacePH store", help: "Sell online with your FLAME PH account", href: "/go/marketplaceph?to=%2Fmy%2Flistings&why=to+open+your+storefront&from=%2Fhome" },
] as const;

/** Rewards a member can earn again and again (growth.ts POINTS). */
export const REPEAT_TASKS = [
  { key: "invite", points: 50, label: "Invite a friend to FLAME PH", help: "When they join and confirm their email", href: "/account/rewards#invite" },
  { key: "event", points: 20, label: "Register for a workshop", help: "Free trainings and webinars", href: "/workshops" },
] as const;

export type TaskRow = { key: string; label: string; help: string; href: string; points: number; done: boolean; note?: string };

/** Philippine midnight today (no daylight saving: UTC+8), as an ISO time, for "today's" point counts. */
export function manilaDayStart(now = new Date()): string {
  const day = 86400000, off = 8 * 3600000;
  return new Date(Math.floor((now.getTime() + off) / day) * day - off).toISOString();
}

/**
 * The Level up list: one-time rewards not yet earned first (biggest first), then today's everyday actions with how many
 * the member has done today, then the repeatable ones. `today` counts today's events by type; `once` holds the one-time
 * types already earned. `left` = points still on offer today from the everyday actions.
 */
export function levelUpTasks({ today, once }: { today: Record<string, number>; once: Set<string> }) {
  const big: TaskRow[] = ONCE_TASKS.filter((t) => !once.has(t.type)).map((t) => ({ key: t.key, label: t.label, help: t.help, href: t.href, points: t.points, done: false, note: "Once" }));
  const daily: TaskRow[] = DAILY_TASKS.map((t) => {
    const n = Math.min(t.perDay, Math.max(0, Number(today[t.type]) || 0));
    return { key: t.key, label: t.label, help: t.help, href: t.href, points: t.points, done: n >= t.perDay, note: `${n} of ${t.perDay} today` };
  });
  // Unfinished everyday actions before finished ones, so the list always leads with something to do.
  daily.sort((a, b) => Number(a.done) - Number(b.done));
  const repeat: TaskRow[] = REPEAT_TASKS.map((t) => ({ key: t.key, label: t.label, help: t.help, href: t.href, points: t.points, done: false, note: "Each time" }));
  const left = DAILY_TASKS.reduce((s, t) => s + t.points * Math.max(0, t.perDay - Math.min(t.perDay, Number(today[t.type]) || 0)), 0);
  const doneToday = daily.filter((t) => t.done).length;
  return { tasks: [...big, ...daily, ...repeat], left, doneToday, dailyCount: daily.length };
}

/**
 * Discover FLAME PH: the member tools and flagship programs, as one tap each. `plus` = the points at which a tool's Plus
 * extras unlock (POINT_UNLOCKS). The Business Pages link is the same signed-in builder link as the phone menu.
 */
export const DISCOVER = [
  { key: "id", icon: "id", title: "Digital ID", line: "Your member ID card", href: "/account#member-id" },
  { key: "minisite", icon: "globe", title: "Mini website", line: "Your own business page", href: "/sso/authorize?client=flamephpages&return=https%3A%2F%2Fpages.flameph.org%2Fdashboard", plus: 300 },
  { key: "pos", icon: "pos", title: "FLAME POS", line: "Free sales and receipts", href: "/pos", plus: 750 },
  { key: "calc", icon: "calc", title: "Calculators", line: "Price, margin, break-even", href: "/business-calculators", plus: 100 },
  { key: "ai", icon: "spark", title: "Ka-FLAME AI", line: "Business help in Taglish", href: "/bizconsult-ai" },
  { key: "learn", icon: "book", title: "Academy", line: "Free courses, webinars", href: "/academy" },
  { key: "group", icon: "cart", title: "Group Orders", line: "Buy together, save", href: "/group-order" },
  { key: "chapter", icon: "map", title: "Chapters", line: "Meet MSMEs near you", href: "/chapters" },
] as const;
