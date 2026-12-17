import { KINDS, PLATFORMS, SCOPES, type Kind, type Platform, type PublicCommunity, type Scope } from "@/lib/communities";

// Community Reach, Phase 4: the pure parts of the community search, filters and sorting (used by the /impact list in the
// browser, the member Home reach section on the server, and the tests).

export const FILTER_FROM = 12;

export const SORTS = {
  featured: "Featured first",
  largest: "Largest first",
  smallest: "Smallest first",
  name: "Name (A to Z)",
  checked: "Recently checked",
  newest: "Newest added",
} as const;
export type Sort = keyof typeof SORTS;

export type DirectoryItem = Pick<PublicCommunity, "id" | "name" | "platform" | "platform_name" | "kind" | "scope" | "region" | "province" | "city" | "count" | "verified_at" | "created_at" | "featured" | "description">;

/** "Facebook groups", "YouTube channels"… one choice per platform + kind that is actually in the list. */
export const typeKey = (c: Pick<DirectoryItem, "platform" | "kind">) => `${c.platform}:${c.kind}`;
export function typeLabel(c: Pick<DirectoryItem, "platform" | "platform_name" | "kind">) {
  const platform = c.platform === "other" ? c.platform_name?.trim() || "Other" : PLATFORMS[c.platform as Platform]?.label ?? "Other";
  return `${platform} ${(KINDS[c.kind as Kind] ?? c.kind).toLowerCase()}s`;
}

/** The area a community serves, as one filter choice: "Nationwide", a region, a province, a city, or overseas. */
export function areaOf(c: Pick<DirectoryItem, "scope" | "region" | "province" | "city">) {
  if (c.scope === "city") return c.city?.trim() || c.province?.trim() || SCOPES.city;
  if (c.scope === "provincial") return c.province?.trim() || SCOPES.provincial;
  if (c.scope === "regional") return c.region?.trim() || SCOPES.regional;
  return SCOPES[c.scope as Scope] ?? SCOPES.national;
}

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);

/** Pure filter + sort, shared with the tests. Featured keeps the database order (featured first, then the admin order). */
export function pick<T extends DirectoryItem>(items: T[], q: { text?: string; type?: string; area?: string; sort?: Sort }): T[] {
  const text = (q.text ?? "").trim().toLowerCase();
  const out = items.filter((c) =>
    (!text || `${c.name} ${c.description ?? ""} ${areaOf(c)}`.toLowerCase().includes(text)) &&
    (!q.type || typeKey(c) === q.type) &&
    (!q.area || areaOf(c) === q.area));
  const by: Record<Sort, ((a: T, b: T) => number) | null> = {
    featured: null,
    largest: (a, b) => (b.count ?? -1) - (a.count ?? -1),
    smallest: (a, b) => (a.count ?? Number.MAX_SAFE_INTEGER) - (b.count ?? Number.MAX_SAFE_INTEGER),
    name: (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
    checked: (a, b) => time(b.verified_at) - time(a.verified_at),
    newest: (a, b) => time(b.created_at) - time(a.created_at),
  };
  const cmp = by[q.sort ?? "featured"];
  return cmp ? [...out].sort(cmp) : out;
}

