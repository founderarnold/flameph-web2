// Menu search (mobile menu Phase 6, owner 1 Dec 2026): find a page from inside the phone menu.
// It searches only the menu list that is already in the code (src/lib/mobile-menu.ts): labels, descriptions, the
// section (category) names in English and Filipino, and the English/Filipino words in SYNONYMS. Everything happens on the
// phone, in memory: no database call, no paid search service, nothing sent anywhere while typing.
// Results follow the same rules as the menu rows: visitors see public rows only, members also see member rows, and a
// dashboard (My Workspaces) shows only when the member's approved role already put it in their menu. Each page still
// checks sign-in and roles on the server.

import {
  CREATE_ACTIONS, GOAL_EXTRAS, GOAL_GROUPS, HOME_LINK, MEMBER_SHORTCUTS, PLATFORM_LINKS, QUICK_SHORTCUTS, SECTIONS, SYNONYMS,
  hrefFor, visibleTo, workspaceLinksFor, type MenuLink,
} from "@/lib/mobile-menu";

/** Who is searching. `roleLinks` = the dashboards this member's approved roles open (MenuMember.roleLinks). */
export type MenuSearchAudience = { signedIn: boolean; tier?: string | null; roleLinks?: MenuLink[] };

/** A homepage goal card (src/components/EcosystemFrontDoor.tsx ACTIONS), passed in by the menu. */
export type GoalCard = { title: string; href: string; external?: boolean; text?: string };

export type MenuResult = {
  label: string;
  /** Where the row goes for this person (members get the member address, e.g. /group-order). */
  href: string;
  external?: boolean;
  newTab?: boolean;
  status?: MenuLink["status"];
  description?: string;
  /** The category the page sits under in the menu, e.g. "Benefits & Free Tools". */
  parent: string;
  /** Other places in the menu that list the same page. */
  alsoIn: string[];
};

/** Lower case, accents removed (ñ → n), "&", "/", "-" and other marks become spaces, spaces squeezed to one. */
export function normalize(s: string): string {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

type Entry = {
  link: MenuLink;
  parent: string;
  alsoIn: string[];
  order: number;
  label: string;
  category: string;
  description: string;
  /** The page's own tag words (English and Filipino), from its row in the menu. */
  tags: string;
  /** Names and tag words from the other places that list the same page. */
  words: string;
  /** Descriptions from the other places that list the same page (they count a little less). */
  more: string;
  /** Filipino or English words this page answers to through SYNONYMS (they count less than its own words). */
  alias: string;
};

/** The Filipino and everyday words, in the same normalized form. */
const SYN: Record<string, string[]> = Object.fromEntries(Object.entries(SYNONYMS).map(([k, v]) => [normalize(k), v.map(normalize)]));

/** " a b " style text, so " term" finds a term at the start of any word. */
const padded = (s: string) => ` ${s} `;

/** Every place a page appears in the menu, in menu order, with its category. */
type Source = { link: MenuLink; parent: string; category: string; card?: boolean };
function sources(a: MenuSearchAudience, goalCards: GoalCard[]): Source[] {
  const out: Source[] = [];
  if (a.signedIn) for (const link of a.roleLinks ?? []) out.push({ link, parent: "My Workspaces", category: "my workspaces dashboard" });
  // Same list as the menu: a row already listed in My Workspaces (e.g. My Business Pages) is not repeated.
  if (a.signedIn) for (const link of workspaceLinksFor(a.roleLinks)) out.push({ link, parent: "My FLAME Workspace", category: "my flame workspace dashboard account" });
  if (a.signedIn) for (const link of MEMBER_SHORTCUTS) out.push({ link, parent: "Your shortcuts", category: "shortcuts account" });
  // The ten menu sections come first, so a page found in several places is shown under its own section.
  for (const s of SECTIONS) {
    // The category's English and Filipino names and its tag words (not its long description, which would match too much).
    const category = `${s.label} ${s.fil} ${s.keywords ?? ""}`;
    const links = s.key === "ecosystem" ? PLATFORM_LINKS : s.links;
    for (const link of links) out.push({ link, parent: s.label, category });
  }
  out.push({ link: HOME_LINK, parent: "Menu", category: "home" });
  for (const link of QUICK_SHORTCUTS) out.push({ link, parent: "Shortcuts", category: "shortcuts" });
  for (const g of GOAL_GROUPS) {
    // Shown as "Goal: Increase Sales" (the goal tiles at the top of the menu).
    const category = `goal ${g.label}`;
    const parent = `Goal: ${g.label}`;
    for (const link of GOAL_EXTRAS[g.key] ?? []) out.push({ link, parent, category });
    for (const t of g.cards) {
      const c = goalCards.find((x) => x.title === t);
      if (c) out.push({ link: { label: c.title, href: c.href, external: c.external, description: c.text }, parent, category, card: true });
    }
  }
  if (a.signedIn) for (const link of CREATE_ACTIONS) out.push({ link, parent: "Create (+)", category: "create post new add" });
  return out;
}

/** A row shows when the menu would show it to this person (same rule as the menu, plus the tier when a row names tiers). */
function allowed(l: MenuLink, a: MenuSearchAudience, fromRoles: boolean): boolean {
  if (fromRoles) return a.signedIn; // already filtered by approved role (roleLinks)
  if (!visibleTo(l, a.signedIn)) return false; // restricted rows never show from the general list
  if (l.tiers?.length) return !!a.tier && l.tiers.includes(a.tier.toLowerCase() as never);
  return true;
}

/**
 * The search list for one person: one entry per address, in menu order. Build it once when the menu opens (or the
 * person changes); each keystroke then only reads this list.
 */
export function buildMenuIndex(a: MenuSearchAudience, goalCards: GoalCard[] = []): Entry[] {
  const roleSet = new Set(a.roleLinks ?? []);
  // Some goal cards share one general address (e.g. the MarketplacePH home page for Buy, Sell and Pasalo a Business):
  // those stay separate results under their own names instead of being merged into one.
  const cardHrefs = goalCards.map((c) => c.href);
  const shared = new Set(cardHrefs.filter((h, i) => cardHrefs.indexOf(h) !== i));
  const by = new Map<string, Entry>();
  let order = 0;
  for (const { link, parent, category, card } of sources(a, goalCards)) {
    if (!allowed(link, a, roleSet.has(link))) continue;
    const href = hrefFor(link, a.signedIn);
    const key = shared.has(link.href) && card ? `${href}|${normalize(link.label)}` : href;
    const had = by.get(key);
    if (had) {
      if (had.parent !== parent && !had.alsoIn.includes(parent)) had.alsoIn.push(parent);
      had.category += ` ${normalize(`${parent} ${category}`)}`;
      had.words += ` ${normalize(`${link.label} ${link.keywords ?? ""}`)}`;
      had.more += ` ${normalize(link.description ?? "")}`;
      continue;
    }
    by.set(key, {
      link: { ...link, href }, parent, alsoIn: [], order: order++,
      label: normalize(link.label),
      category: normalize(`${parent} ${category}`),
      description: normalize(link.description ?? ""),
      tags: normalize(link.keywords ?? ""),
      words: "",
      more: "",
      alias: "",
    });
  }
  // A page tagged with an English word also answers to its Filipino word (financing → puhunan), and the other way round.
  // Whole words only here, so "post" is not taken for "pos".
  for (const e of by.values()) {
    const all = padded(`${e.label} ${e.description} ${e.tags} ${e.words} ${e.more}`);
    const extra = Object.entries(SYN).filter(([k, vals]) => !all.includes(` ${k}`) && vals.some((v) => all.includes(` ${v} `))).map(([k]) => k);
    e.alias = extra.join(" ");
  }
  return [...by.values()];
}

/** Whole words in the list, so a short known word like "pos" does not also match "post" or "position". */
const wordsCache = new WeakMap<Entry[], Set<string>>();
function knownWords(index: Entry[]) {
  let set = wordsCache.get(index);
  if (!set) {
    set = new Set(index.flatMap((e) => `${e.label} ${e.category} ${e.description} ${e.tags} ${e.words} ${e.more} ${e.alias}`.split(" ")));
    wordsCache.set(index, set);
  }
  return set;
}

/**
 * Search the list. Case and extra spaces don't matter. Every word typed must match (in the name, the category, the
 * description, or the English/Filipino words); a word also counts when one of its meanings in SYNONYMS matches.
 * Best matches first: the name, then the category, then the rest; ties keep the menu order.
 */
export function searchMenu(index: Entry[], query: string, limit = 20): MenuResult[] {
  const terms = [...new Set(normalize(query).split(" ").filter(Boolean))];
  if (!terms.length) return [];
  const known = knownWords(index);
  // A meaning from SYNONYMS is a whole word (plural allowed): "work" means work, not workshop.
  const hitWord = (text: string, m: string) => { const t = padded(text); return t.includes(` ${m} `) || t.includes(` ${m}s `); };
  const hit = (text: string, term: string) => {
    const t = padded(text);
    // Up to three letters and a whole word (pos, ai, lgu): whole words only. Otherwise the start of any word.
    return term.length <= 3 && known.has(term) ? t.includes(` ${term} `) : t.includes(` ${term}`);
  };
  const scored: { e: Entry; score: number }[] = [];
  for (const e of index) {
    let score = 0;
    let ok = true;
    for (const term of terms) {
      const means = SYN[term] ?? [];
      let s = 0;
      if (e.label === term) s = 12;
      else if (hit(e.label, term)) s = 8;
      else if (hit(e.tags, term)) s = 5;
      else if (hit(e.category, term)) s = 4;
      else if (hit(e.words, term)) s = 4;
      else if (hit(e.description, term)) s = 3;
      else if (hit(e.more, term) || hit(e.alias, term)) s = 2;
      else if (means.some((m) => hitWord(e.label, m))) s = 2;
      else if (means.some((m) => hitWord(`${e.category} ${e.description} ${e.tags} ${e.words} ${e.more}`, m))) s = 1;
      if (!s) { ok = false; break; }
      score += s;
    }
    if (ok) scored.push({ e, score });
  }
  return scored
    .sort((x, y) => y.score - x.score || x.e.order - y.e.order)
    .slice(0, limit)
    .map(({ e }) => ({
      label: e.link.label, href: e.link.href, external: e.link.external, newTab: e.link.newTab, status: e.link.status,
      description: e.link.description, parent: e.parent, alsoIn: e.alsoIn,
    }));
}

/** Words shown under the search box and in the no-results message, so people know they can type Filipino. */
export const SEARCH_EXAMPLES = ["puhunan", "trabaho", "tipid", "benta", "libre", "training"];
