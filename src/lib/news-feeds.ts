// Business news headlines for the feed, the signed-in Home and the weekly email: title, source and link, from public
// Philippine and world business and government news. Fetched by /api/cron/news. We never copy the article text; members
// open the source to read it. The Home cards show the picture the publisher offers for sharing (its og:image), loaded
// from the publisher's own address, as link previews do (14 Dec 2026, owner ask: news with images).

/** news: Philippine business news. gov: Biz updates from government agencies. global: business news abroad. */
export type NewsGroup = "news" | "gov" | "global";

/**
 * rss: an RSS or Atom feed. page: a news list page with no feed; `link` picks the article links on it, and each
 * article's own title, picture and date tags (og:title, og:image, article:published_time) are read.
 */
export type NewsSource = { name: string; url: string; filter?: boolean; group: NewsGroup; kind?: "rss" | "page"; link?: RegExp; max?: number };

/** Business sections of national news outlets (checked live on 18 Nov 2026) and, since 14 Dec 2026, government news
 *  (Philippine News Agency business desk, which carries DTI, SEC, BSP, DOF, BOI and DOST news; DOST's own feed) and world
 *  business news (BBC Business). `filter: true` keeps only business topics, for a source that mixes all news.
 *  Checked 14 Dec 2026 and left out: DTI (no feed, its /feed redirects home), SEC and PIA (their sites block readers). */
export const NEWS_SOURCES: NewsSource[] = [
  { name: "BusinessWorld", url: "https://www.bworldonline.com/feed/", group: "news" },
  { name: "Inquirer Business", url: "https://business.inquirer.net/feed", group: "news" },
  { name: "Philstar Business", url: "https://www.philstar.com/rss/business", group: "news" },
  { name: "GMA Money", url: "https://data.gmanetwork.com/gno/rss/money/feed.xml", group: "news" },
  { name: "Philippine News Agency", url: "https://www.pna.gov.ph/news/business", group: "gov", kind: "page", link: /\/article\/[a-z0-9-]{8,200}$/, max: 10 },
  { name: "DOST", url: "https://www.dost.gov.ph/knowledge-resources/news.feed?type=rss", group: "gov", max: 6 },
  { name: "BBC Business", url: "https://feeds.bbci.co.uk/news/business/rss.xml", group: "global", max: 8 },
];

/** Which tab a headline belongs to, from its source (old rows keep working: unknown sources are Philippine news). */
export const newsGroup = (source: string): NewsGroup => NEWS_SOURCES.find((s) => s.name === source)?.group ?? "news";

/** Government agencies and business authorities named in a headline, for the "Biz update" tag on its card. */
const AGENCIES: [RegExp, string][] = [
  [/\bDTI\b|[Tt]rade and [Ii]ndustry/, "DTI"], [/\bSEC\b|Securities and Exchange/, "SEC"], [/\bDOST\b|[Ss]cience and [Tt]echnology/, "DOST"],
  [/\bBSP\b|Bangko Sentral/, "BSP"], [/\bBIR\b|Internal Revenue/, "BIR"], [/\bDOF\b|Department of Finance/, "DOF"],
  [/\bBOI\b|Board of Investments/, "BOI"], [/\bPEZA\b/, "PEZA"], [/\bDOLE\b|Labor and Employment/, "DOLE"],
  [/\bDA\b|Department of Agriculture/, "DA"], [/\bDepDev\b|\bNEDA\b/, "DepDev"], [/\bDICT\b/, "DICT"], [/\bTESDA\b/, "TESDA"],
  [/\bPSA\b|Statistics Authority/, "PSA"], [/\bSSS\b/, "SSS"], [/Pag-?IBIG/, "Pag-IBIG"], [/\bDOE\b|Department of Energy/, "DOE"],
  [/\bDOT\b|Department of Tourism/, "DOT"], [/\bFDA\b/, "FDA"], [/\bIPOPHL\b|Intellectual Property Office/, "IPOPHL"], [/\bERC\b/, "ERC"],
];
export const agencyOf = (title: string): string | null => AGENCIES.find(([re]) => re.test(title))?.[1] ?? null;

/** For an all-topics feed: keep only business, trade, jobs and government programs for MSMEs. */
const BUSINESS_RE = /\b(msmes?|smes?|business(es)?|negosyo|dti|trade|export|import|invest\w*|economy|economic|gdp|inflation|peso|bsp|loans?|credit|tax|bir|sec|jobs?|employment|dole|tourism|agri\w*|farmers?|fisher\w*|manufactur\w*|retail|prices?|startups?|entrepreneur\w*|market|supply|tariff|budget|infrastructure|energy|power rates?|digital)\b/i;

export type Headline = { url: string; title: string; source: string; published_at: string };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…" };
export const decode = (t: string) => t
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/<[^>]+>/g, "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
  .replace(/\s+/g, " ").trim();

const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"))?.[1] ?? null;

/** Headlines from one RSS or Atom document: newest first, https links only, at most `max`. */
export function parseFeed(xml: string, source: string, opts: { max?: number; filter?: boolean; now?: number } = {}): Headline[] {
  const now = opts.now ?? Date.now();
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  const out: Headline[] = [];
  for (const b of blocks) {
    const title = decode(tag(b, "title") ?? "");
    let link = decode(tag(b, "link") ?? "");
    if (!link) link = b.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "";
    const when = new Date(decode(tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated") ?? tag(b, "dc:date") ?? ""));
    let url: URL;
    try { url = new URL(link.replace(/^http:\/\//i, "https://")); } catch { continue; }
    if (url.protocol !== "https:" || title.length < 5) continue;
    const at = Number.isNaN(when.getTime()) || when.getTime() > now + 3600000 ? new Date(now) : when;
    if (now - at.getTime() > 14 * 86400000) continue;
    if (opts.filter && !BUSINESS_RE.test(title)) continue;
    out.push({ url: url.toString().slice(0, 600), title: title.slice(0, 300), source, published_at: at.toISOString() });
  }
  return out.sort((a, b) => b.published_at.localeCompare(a.published_at)).slice(0, opts.max ?? 12);
}

/** Article links on a news list page (a `page` source): absolute https links on the same site, first seen first, no repeats. */
export function parseListing(html: string, base: string, link: RegExp, max = 10): string[] {
  const out: string[] = [];
  const host = new URL(base).hostname.replace(/^www\./, "");
  for (const m of html.matchAll(/href=["']([^"'#?]+)["']/gi)) {
    let u: URL;
    try { u = new URL(m[1], base); } catch { continue; }
    if (u.protocol !== "https:" || u.hostname.replace(/^www\./, "") !== host || !link.test(u.pathname)) continue;
    const href = u.toString();
    if (!out.includes(href)) out.push(href);
    if (out.length >= max) break;
  }
  return out;
}

const metaContent = (html: string, key: string) => {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, "i");
  const tagText = html.match(re)?.[0];
  const m = tagText?.match(/content="([^"]*)"|content='([^']*)'/i);
  return m ? decode(m[1] ?? m[2] ?? "") : "";
};

/** A picture address we will show: https only, not an icon, logo or seal, at most 800 characters. */
export function safeImage(raw: string | null | undefined, base: string): string | null {
  if (!raw) return null;
  let u: URL;
  try { u = new URL(raw.trim(), base); } catch { return null; }
  if (u.protocol === "http:") u.protocol = "https:";
  if (u.protocol !== "https:" || /(logo|favicon|icon|seal|masthead|placeholder|default[-_]?image|blank)\b/i.test(u.pathname)) return null;
  if (!/\.(jpe?g|png|webp|avif|gif)$/i.test(u.pathname) && !/\/(image|img|photo|media|ichef)/i.test(u.toString())) return null;
  const href = u.toString();
  return href.length <= 800 ? href : null;
}

/**
 * The share picture of an article page: og:image, then twitter:image, then the first photo inside the article body.
 * BBC thumbnails come in a sharper size. null when the page offers none.
 */
export function articleImage(html: string, base: string): string | null {
  const og = safeImage(metaContent(html, "og:image") || metaContent(html, "og:image:url") || metaContent(html, "twitter:image"), base);
  const body = html.match(/<(article|div[^>]+itemprop=["']articleBody["'])[\s\S]*?<\/(article|div)>/i)?.[0] ?? "";
  const inBody = [...body.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map((m) => safeImage(m[1], base)).find(Boolean) ?? null;
  const img = og ?? inBody;
  return img ? img.replace(/(ichef\.bbci\.co\.uk\/[^/]+\/[^/]+\/)240\//, "$1800/") : null;
}

/** One article's headline and date from its own tags (for a `page` source). null when it has no usable title. */
export function articleHeadline(html: string, url: string, source: string, now = Date.now()): Headline | null {
  const title = (metaContent(html, "og:title") || decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "")).slice(0, 300);
  if (title.length < 5) return null;
  const when = new Date(metaContent(html, "article:published_time") || metaContent(html, "og:updated_time") || "");
  const at = Number.isNaN(when.getTime()) || when.getTime() > now + 3600000 ? new Date(now) : when;
  if (now - at.getTime() > 14 * 86400000) return null;
  return { url: url.slice(0, 600), title, source, published_at: at.toISOString() };
}

/** The source's name and how long ago, for the feed card and the email. */
export const headlineSub = (h: { source: string; published_at: string }) =>
  `${h.source} · ${new Date(h.published_at).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium" })}`;
