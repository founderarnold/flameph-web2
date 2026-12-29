// One FLAME PH ecosystem: flameph.org (community, learning, support), MarketplacePH (buying, selling, delivery, jobs)
// and NegosyoDepot (business packages, suppliers, Fulfillment by MSMEs). One FLAME PH sign-in works on all three
// (single sign-on; MarketplacePH also keeps its own linked account). ManagersPizza.com has its own sign-up (see PLATFORMS).
// Links from flameph.org into the other two go through /go/<app>, a short "opening the focused app" screen,
// and only to the addresses listed here (no open redirects).

export type AppKey = "flameph" | "marketplaceph" | "negosyodepot";

/**
 * `signIn`: the site's own existing "sign in with FLAME PH" start page (Phase 10A, one-time ticket bound to the browser,
 * no sign-in token in the address). /go sends signed-in members through it so they arrive signed in, even when that
 * site checked earlier and found them signed out (its "checked" cookie would otherwise skip the check for 6 hours).
 */
export type EcoApp = { key: AppKey; name: string; url: string; focus: string; fil: string; paths: RegExp; signIn?: (next: string) => string };

export const ECO_APPS: Record<AppKey, EcoApp> = {
  flameph: { key: "flameph", name: "FLAME PH", url: "https://www.flameph.org", focus: "Community, membership, business tools and learning", fil: "Komunidad at suporta", paths: /^\/[a-z0-9/-]*$/ },
  marketplaceph: {
    key: "marketplaceph", name: "MarketplacePH", url: "https://www.marketplaceph.com", focus: "Online selling, customers, jobs and hiring", fil: "Bilihan at bentahan",
    signIn: (next) => `/auth/flame/start?next=${encodeURIComponent(next)}`,
    paths: /^\/(|search|categories|looking-for|looking-for\/new|sell|sell\/new|sell\/verify|sell\/property\/RE-[0-9]{4,6}|sell\/mapiles|delivery|delivery\/new|delivery\/register|jobs|jobs\/post|jobs\/profile|business|business\/suppliers|my\/listings|my\/store|faq|flame)$/,
  },
  negosyodepot: {
    key: "negosyodepot", name: "NegosyoDepot", url: "https://www.negosyodepot.com", focus: "B2B products, suppliers and business packages", fil: "Negosyo packages at supplier",
    signIn: (next) => `/auth/flame/start?mode=login&next=${encodeURIComponent(next)}`,
    paths: /^\/(#\/(|inbox(\/(franchise_lead|deal_room|supplier_request|requirement_quote|service_consult)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?|explore|find|suppliers|post|looking-for|partners|grow|scale|sell-business|funder-finder|investor-funder|ecosystem|faq|fulfillment(\/(network|providers|provider-register|provider-list|cost-estimator|start|order-fulfillment|self-fulfill|partner-onboarding|pricing|quote-checklist|trust|guides|b2b|online-selling|optional-services|costs))?))?$/,
  },
};

export const OTHER_APPS: AppKey[] = ["marketplaceph", "negosyodepot"];

const isOther = (k: string): k is "marketplaceph" | "negosyodepot" => k === "marketplaceph" || k === "negosyodepot";

/**
 * The full address on the other app, or null when the path is not one we send members to.
 * `signedIn`: the member is signed in on flameph.org, so go through that site's own sign-in start page, which asks
 * flameph.org who they are and comes back to the same page signed in. Only listed paths, only listed sites.
 */
export function ecoTarget(app: string, to: string | null | undefined, signedIn = false): string | null {
  if (!isOther(app)) return null;
  const path = to && to.length <= 80 ? to : "/";
  if (path.includes("//") || !ECO_APPS[app].paths.test(path)) return null;
  const a = ECO_APPS[app];
  if (signedIn && a.signIn) return `${a.url}${a.signIn(path)}`;
  return `${a.url}${path === "/" ? "/" : path}`;
}

/** A page on flameph.org to come back to from /go ("Stay on FLAME PH"): same-site paths only, else the home page. */
export function safeFrom(from: string | null | undefined): string {
  if (!from || from.length > 200 || !from.startsWith("/") || from.startsWith("//") || from.includes("\\") || from.startsWith("/go/")) return "/";
  return /^[\x21-\x7e]+$/.test(from) ? from : "/";
}

/**
 * The flameph.org link that opens a page of MarketplacePH or NegosyoDepot, with why the member is going there.
 * `from`: the flameph.org page they were on, so "Stay on FLAME PH" on the /go screen takes them back to it.
 */
export function goHref(app: "marketplaceph" | "negosyodepot", to = "/", why?: string, from?: string) {
  const q = new URLSearchParams({ to });
  if (why) q.set("why", why);
  if (from && safeFrom(from) !== "/") q.set("from", from);
  return `/go/${app}?${q.toString()}`;
}

/** For an existing absolute link (goal cards, menus): the /go link when it is one of the two apps, else the link unchanged. */
export function viaGo(href: string, why?: string): string {
  let u: URL;
  try { u = new URL(href); } catch { return href; }
  const host = u.hostname.replace(/^www\./, "");
  const app = host === "marketplaceph.com" ? "marketplaceph" : host === "negosyodepot.com" ? "negosyodepot" : null;
  if (!app || u.protocol !== "https:") return href;
  const to = `${u.pathname}${u.search}${u.hash}` || "/";
  return ecoTarget(app, to) ? goHref(app, to, why) : href;
}

/** Why the member is going there, in a few words ("to sell your products"). Only plain short text is shown. */
export const cleanWhy = (why?: string | null) => (why && /^[\p{L}\p{N} ,.'&()-]{3,80}$/u.test(why) ? why : null);
