// Shared stories (0060, owner request 20 Dec 2026): a member may show a post's photo or video as a story on the other
// FLAME PH sites. Plain rules only (no server imports), so the tests and the browser can use them.

/** The sites a member can also show a post on, in the order the composer lists them. */
export const SHARE_SITES = {
  negosyodepot: { label: "NegosyoDepot.com", text: "Business packages, franchises and B2B suppliers", origins: ["https://www.negosyodepot.com", "https://negosyodepot.com"] },
  marketplaceph: { label: "MarketplacePH.com", text: "Products, storefronts and jobs", origins: ["https://www.marketplaceph.com", "https://marketplaceph.com"] },
  managerspizza: { label: "ManagersPizza.com", text: "Pizza business and Manager/CEO training", origins: ["https://www.managerspizza.com", "https://managerspizza.com"] },
} as const;
export type ShareSite = keyof typeof SHARE_SITES;
export const SHARE_SITE_KEYS = Object.keys(SHARE_SITES) as ShareSite[];
export const isShareSite = (v: unknown): v is ShareSite => typeof v === "string" && v in SHARE_SITES;

/** The chosen sites from a form (any order, repeats and unknown values dropped). */
export function cleanShareSites(values: unknown[]): ShareSite[] {
  return SHARE_SITE_KEYS.filter((k) => values.includes(k));
}

/** How long a shared story stays in the other sites' Stories row (same as flameph.org's own row). */
export const SHARED_STORY_DAYS = 3;
export const SHARED_STORY_MAX = 12;
export const CAPTION_MAX = 140;

/** The first words of a post, for the story's caption on the other site: one line, no links. */
export function storyCaption(body: string | null | undefined): string {
  const flat = String(body ?? "").replace(/https?:\/\/\S+/gi, "").replace(/\s+/g, " ").trim();
  if (flat.length <= CAPTION_MAX) return flat;
  const cut = flat.slice(0, CAPTION_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 80 ? cut.slice(0, space) : cut).replace(/[\s,.;:-]+$/, "")}…`;
}

/** The CORS origin to answer with: only the site's own addresses. */
export function allowedOrigin(site: ShareSite, origin: string | null): string | null {
  return origin && (SHARE_SITES[site].origins as readonly string[]).includes(origin) ? origin : null;
}

/** Where "Create story" on another site sends the member: flameph.org's New Post, that site already ticked. */
export const createStoryHref = (site: ShareSite) => `https://www.flameph.org/new-post?share=${site}&story=1#post-photos`;
