// Directory search and filters for Find members (/members): name or place, industry, chapter, region, and
// "has a mini-website". Pure functions, so the tests can check them without a database.
import { REGION_OF, regionOf } from "@/content/ph-regions";
import { INDUSTRIES, INDUSTRY_NAMES } from "@/lib/industries";

/** Philippine regions, north to south, in the same words saved on listings. */
export const REGIONS = [...new Set(Object.values(REGION_OF))];

export type DirectoryFilters = { q: string; industry: string; chapter: string; region: string; minisite: boolean; category?: string; verified?: boolean; types?: string[] };
const CATEGORIES = INDUSTRIES.flatMap((i) => i.subs);
type Row = { owner_id: string; name: string; city: string | null; province: string | null; region?: string | null; sector: string | null; subsector?: string | null; chapter_id?: string | null; verified?: boolean | null };

/** Member types picked in "Find members by type": from `?type=a&type=b` or `?type=a,b`. Only values in `allowed` (the
 *  profile types, MEMBER_TYPES in src/lib/investor.ts) are kept, each once, in the order of `allowed`. */
export function readTypes(v: string | string[] | undefined, allowed: readonly string[]): string[] {
  const picked = new Set((Array.isArray(v) ? v : [v ?? ""]).flatMap((x) => x.split(",")).map((x) => x.trim()));
  return allowed.filter((t) => picked.has(t)).slice(0, 6);
}

/** Cleans what came in the address bar: unknown values are dropped, never trusted. */
export function readFilters(sp: Record<string, string | string[] | undefined>, chapterIds: string[], typeIds: readonly string[] = []): DirectoryFilters {
  const one = (k: string) => { const v = sp[k]; return Array.isArray(v) ? v[0] : v; };
  return {
    q: (one("q") ?? "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 60),
    industry: INDUSTRY_NAMES.includes(one("industry") ?? "") ? one("industry")! : "",
    chapter: chapterIds.includes(one("chapter") ?? "") ? one("chapter")! : "",
    region: REGIONS.includes(one("region") ?? "") ? one("region")! : "",
    minisite: one("minisite") === "1",
    category: CATEGORIES.includes(one("category") ?? "") ? one("category")! : "",
    verified: one("verified") === "1",
    types: readTypes(sp.type, typeIds),
  };
}

/** The listing's region: the saved one, or worked out from the province. */
export const rowRegion = (b: Row) => b.region || regionOf(b.province) || null;

export function filterDirectory<T extends Row>(rows: T[], f: DirectoryFilters, withMinisite: Set<string>): T[] {
  return rows.filter((b) =>
    (!f.industry || b.sector === f.industry) &&
    (!f.chapter || b.chapter_id === f.chapter) &&
    (!f.region || rowRegion(b) === f.region) &&
    (!f.minisite || withMinisite.has(b.owner_id)) &&
    (!f.category || b.subsector === f.category) &&
    (!f.verified || Boolean(b.verified)) &&
    (!f.q || `${b.name} ${b.subsector ?? ""} ${b.city ?? ""} ${b.province ?? ""}`.toLowerCase().includes(f.q)));
}

/** The address of the current search, to come back to after Follow. */
export function filtersQuery(f: DirectoryFilters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.industry) p.set("industry", f.industry);
  if (f.chapter) p.set("chapter", f.chapter);
  if (f.region) p.set("region", f.region);
  if (f.minisite) p.set("minisite", "1");
  if (f.category) p.set("category", f.category);
  if (f.verified) p.set("verified", "1");
  for (const t of f.types ?? []) p.append("type", t);
  const s = p.toString();
  return s ? `?${s}` : "";
}
