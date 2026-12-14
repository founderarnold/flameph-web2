// Ad placements (Workshop Pilot Phase 7, migration 0051): which place a page is about, and words for the sponsor credit.
// The cards themselves come from the database (campaign_cards_place, event_sponsor_credits), which checks everything
// again on every card served. No imports (loaded directly by the tests).

/** A page about one official place: a city or municipality, a province, or a whole region (PSGC codes). */
export type PlaceRef = { level: "city" | "province" | "region"; code: string; label: string };

/** The three chapter region pages (/chapters/<slug>) and their official region codes. */
export const REGION_PAGE_CODES: Record<string, string> = { ncr: "1300000000", calabarzon: "0400000000", "central-luzon": "0300000000" };

/** Sponsor tiers (Phase 5 offers), as shown in the "Thank you to our sponsors" list. */
export const TIER_LABELS: Record<string, string> = { featured: "Featured Event Sponsor", kiosk_demo: "Kiosk & Demo Sponsor", community: "Community Sponsor" };
export const tierLabel = (t: string) => TIER_LABELS[t] ?? "Sponsor";

/** A standard credit as served by event_sponsor_credits (0051). Public listing fields only. */
export type SponsorCredit = {
  business_name: string; business_slug: string; business_city: string | null; business_province: string | null;
  tier: string; kiosk_label: string | null; kiosk_map_url: string | null;
};
export const listingHref = (slug: string) => `/members/${encodeURIComponent(slug)}`;

/** Loose key, the same idea as matchTown(): "City of Imus", "Imus City" and "imus" are one key. */
export const placeKey = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/\bsto\.?\s/g, "santo ").replace(/\bsta\.?\s/g, "santa ")
  .replace(/\b(city of|municipality of|city|municipality)\b/g, "").replace(/[^a-z0-9]/g, "");
const exact = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export type PlaceCity = { code: string; name: string; province: string; region: string };
export type PlaceProvince = { code: string; name: string; region: string };
export type PlaceRegion = { code: string; names: string[] };

/**
 * What a visitor typed in the chapter search, as one official place, or null. Never a guess: it must name exactly one
 * pilot city, province or region ("Imus", "Imus City", "Imus, Cavite", "Cavite", "NCR"). Two towns with the same name
 * ("San Jose") without a province give null, so no card is shown rather than the wrong one.
 */
export function resolvePlace(q: string, cities: PlaceCity[], provinces: PlaceProvince[], regions: PlaceRegion[]): PlaceRef | null {
  const t = exact(q ?? "");
  if (!t || t.length > 80) return null;
  // 1. Exact names first: a region, a province, or a city with or without its province.
  const hits: PlaceRef[] = [];
  for (const r of regions) if (r.names.some((n) => exact(n) === t)) hits.push({ level: "region", code: r.code, label: r.names[0] });
  for (const p of provinces) if (exact(p.name) === t) hits.push({ level: "province", code: p.code, label: p.name });
  for (const c of cities) if (exact(c.name) === t || exact(`${c.name}, ${c.province}`) === t) hits.push({ level: "city", code: c.code, label: `${c.name}, ${c.province}` });
  const unique = (list: PlaceRef[]) => (list.length > 0 && list.every((h) => h.level === list[0].level && h.code === list[0].code) ? list[0] : null);
  if (hits.length) return unique(hits);
  // 2. A city written loosely ("imus", "City of Imus"), optionally with its province after a comma.
  const [cityPart, provPart] = t.split(",").map((s) => s.trim());
  const k = placeKey(cityPart);
  if (!k) return null;
  const loose = cities.filter((c) => placeKey(c.name) === k && (!provPart || exact(c.province) === provPart))
    .map((c) => ({ level: "city" as const, code: c.code, label: `${c.name}, ${c.province}` }));
  return unique(loose);
}
