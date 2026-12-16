// The signed-in member app shell: the Home feed, the five action tabs and the rules for getting back to the feed.

/** The Home feed: the landing screen after sign-in and the place every finished action returns to. */
export const FEED = "/home";

export type TabKey = "home" | "workspace" | "create" | "inbox" | "menu" | "explore" | "join" | "tools" | "negosyodepot" | "marketplaceph";
/**
 * `href` null: the tab opens a sheet (Create) or the menu drawer (Menu) instead of a page.
 * `app`: the tab opens another FLAME PH ecosystem site, through the existing /go screen (which signs the member in there).
 */
export type Tab = { key: TabKey; href: string | null; label: string; app?: "negosyodepot" | "marketplaceph"; lines?: [string, string] };

/**
 * The /go links of the two ecosystem tabs, written out because the tests and build scripts read this file on its own.
 * They equal goHref("negosyodepot", "/") and goHref("marketplaceph", "/my/listings", "to open your storefront") from
 * src/lib/ecosystem.ts (a test checks they match). MarketplacePH /my/listings is the member's own storefront listings.
 */
export const NEGOSYODEPOT_TAB = "/go/negosyodepot?to=%2F";
export const MARKETPLACEPH_TAB = "/go/marketplaceph?to=%2Fmy%2Flistings&why=to+open+your+storefront";

/**
 * Phone bottom bar for signed-in members: Home, Workspace, Create, NegosyoDepot, MarketplacePH (owner, 16 Dec 2026).
 * Before that (navigation Phase 1; the owner chose these tabs on 28 Nov 2026, replacing the
 * 16/22 Nov bar Group Order, Fulfillment, New Post, Flame POS, More). Group Order, Fulfillment and Flame POS stay as big
 * shortcuts at the top of the Menu, and Start a Group Order is in Create.
 */
export const TABS: Tab[] = [
  { key: "home", href: FEED, label: "Home" },
  { key: "workspace", href: "/workspace", label: "Workspace" },
  { key: "create", href: null, label: "Create" },
  // Owner, 16 Dec 2026 (Facebook-style Home): Inbox and Menu make way for the two ecosystem sites. The menu moved to the
  // button at the top left of the header; the inbox stays in Workspace, the alert strip and the Home quick actions.
  { key: "negosyodepot", href: NEGOSYODEPOT_TAB, label: "NegosyoDepot", app: "negosyodepot", lines: ["Negosyo", "Depot"] },
  { key: "marketplaceph", href: MARKETPLACEPH_TAB, label: "MarketplacePH", app: "marketplaceph", lines: ["Marketplace", "PH"] },
];

/** Phone bottom bar for visitors (not signed in). Menu opens the same drawer, with Join and Log in at the top. */
export const VISITOR_TABS: Tab[] = [
  { key: "home", href: "/", label: "Home" },
  { key: "explore", href: "/explore", label: "Explore" },
  { key: "join", href: "/join", label: "Join Free" },
  { key: "tools", href: "/benefits", label: "Free Tools" },
  { key: "menu", href: null, label: "Menu" },
];

/**
 * Top-level member pages: the phone's back button from any of them returns to the feed, not out of the app.
 * The old bottom-tab pages keep this behaviour so nothing changes for members who use them.
 */
export const TOP_LEVEL = ["/workspace", "/workspace/inbox", "/group-order", "/fulfillment", "/new-post", "/pos", "/more"];

/** For signed-in members these public addresses show the member version (same URL; visitors keep the public page). */
export const MEMBER_REWRITES: Record<string, string> = { "/fulfillment": "/m/fulfillment", "/pos": "/m/pos", "/bizconsult-ai": "/m/ai", "/academy": "/m/academy", "/volunteering": "/m/volunteering" };

/** Pages that start something from the Create (+) sheet: the Create tab lights up on them. */
export const CREATE_PAGES = ["/new-post", "/group-order/new", "/requests/new"];
const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/**
 * The member tab a page belongs to (Phase 8: active-tab highlighting covers the pages behind each tab, not only the tab's
 * own address). Create: the pages the Create sheet opens. Workspace: My FLAME Workspace
 * (with its Inbox), Account, Requests & Quotes and Transaction Records. Messages has its own button in the header. Anything else (the feed's own sub-pages, Group Order, public pages)
 * lights no tab.
 */
export const activeTab = (pathname: string) => {
  if (pathname === FEED) return TABS[0];
  if (CREATE_PAGES.includes(pathname)) return TABS[2];
  if (["/workspace", "/account", "/requests", "/records"].some((b) => under(pathname, b))) return TABS[1];
  return null;
};

/** Visitor tabs and the other pages that belong to each (Phase 8). */
const VISITOR_PAGES: Partial<Record<TabKey, string[]>> = {
  explore: ["/explore", "/start", "/search"],
  join: ["/join", "/login"],
  tools: ["/benefits", "/business-calculators", "/calculators"],
};

/** The visitor tab a page belongs to. */
export const activeVisitorTab = (pathname: string) => {
  if (pathname === "/") return VISITOR_TABS[0];
  return VISITOR_TABS.find((t) => VISITOR_PAGES[t.key]?.some((b) => under(pathname, b))) ?? null;
};

/** Kinds of finished action the feed can scroll to and confirm. */
export type FeedDone = "posted" | "post-held" | "post-deleted" | "commented" | "comment-held" | "group-order-started" | "group-order-joined" | "group-order-left" | "deal-confirmed" | "profile" | "consents" | "onboarded";

/** Where a finished action sends the member: the feed, scrolled to the result (an element id on the feed). */
export function feedResult(done: FeedDone, focusId?: string) {
  const q = new URLSearchParams({ done });
  if (focusId) q.set("focus", focusId);
  return `${FEED}?${q.toString()}`;
}

export const DONE_TEXT: Record<FeedDone, string> = {
  posted: "Your post is live. Here it is in your feed.",
  "post-held": "Your post is waiting for a check by a FLAME PH moderator because it mentions guaranteed or fixed returns, or a recruitment or pyramid structure. Only you can see it for now.",
  "post-deleted": "Your post was deleted.",
  commented: "Your comment is posted.",
  "comment-held": "Your comment is waiting for a check by a FLAME PH moderator before other members can see it.",
  "group-order-started": "Your group order is open. Here it is in your feed.",
  "group-order-joined": "You joined the group order. Here it is in your feed.",
  "group-order-left": "You left the group order.",
  "deal-confirmed": "Deal confirmed. Here is the record in your feed.",
  profile: "Profile saved.",
  consents: "Your choices are saved. You can change them anytime in Settings.",
  onboarded: "You're all set. Welcome to FLAME PH!",
};

/** The same page with ?focus=<id> set, so the feed (or a post page) scrolls back to the thing the member just acted on. */
export function withFocus(back: string, focusId: string, done?: FeedDone) {
  const [path, query = ""] = back.split("?");
  const q = new URLSearchParams(query.split("#")[0]);
  q.set("focus", focusId);
  q.delete("done");
  if (done) q.set("done", done);
  return `${path}?${q.toString()}`;
}
