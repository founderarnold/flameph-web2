// The richer member profile (0065, owner ask 22 Dec 2026): headline, ID tags, business background, products or
// services, what the member is looking for, website and Facebook links, affiliations, and what the digital ID shows.
// Pure functions so tests can run them directly.

/** Organisations members often belong to: suggestions only, members may type any organisation. */
export const AFFILIATION_SUGGESTIONS = [
  "Rotary Club", "Freemasonry (Masonic Lodge)", "Knights of Columbus", "Fraternal Order of Eagles (Philippine Eagles)", "Lions Club",
  "JCI (Junior Chamber International)", "Kiwanis", "Zonta", "Soroptimist International", "Philippine Chamber of Commerce and Industry (PCCI)",
  "Filipino-Chinese Chamber of Commerce", "Integrated Bar of the Philippines", "PICPA", "Alpha Phi Omega", "Tau Gamma Phi",
  "Parish council or ministry", "Homeowners association", "Barangay council", "Cooperative",
];

export const PROFILE_LIMITS = { headline: 80, tag: 30, text: 800, link: 300, affiliations: 6 } as const;

const clean = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[ \t]+/g, " ").trim().slice(0, n) : "");

/** A web link a member typed: adds https:// when missing, accepts only http(s), no spaces or angle brackets. */
export function cleanLink(v: unknown): string | null {
  let t = clean(v, PROFILE_LIMITS.link);
  if (!t) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = `https://${t.replace(/^\/+/, "")}`;
  return /^https?:\/\/[^\s<>"]+\.[^\s<>"]+$/i.test(t) ? t : null;
}

/** A Facebook page link: facebook.com, fb.com or fb.me only (what the database accepts). */
export function cleanFacebook(v: unknown): string | null {
  const t = cleanLink(v);
  if (!t) return null;
  const https = t.replace(/^http:/i, "https:");
  return /^https:\/\/([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me)(\/[^\s<>"]*)?$/i.test(https) ? https : null;
}

export type ProfileForm = {
  headline: string | null; id_tags: string[]; about_business: string | null; offerings: string | null; looking_for: string | null;
  website_url: string | null; facebook_url: string | null; affiliations: { org: string; position: string; chapter: string }[];
  show_affiliations: boolean; id_show_mobile: boolean; id_show_website: boolean; id_show_facebook: boolean;
};

/** Reads the "Business profile and digital ID" form. Returns the row to save and any field the member must fix. */
export function readProfileForm(get: (k: string) => unknown, getAll: (k: string) => unknown[]): { row: ProfileForm; bad: string[] } {
  const bad: string[] = [];
  const websiteRaw = clean(get("website_url"), PROFILE_LIMITS.link), fbRaw = clean(get("facebook_url"), PROFILE_LIMITS.link);
  const website_url = cleanLink(websiteRaw), facebook_url = cleanFacebook(fbRaw);
  if (websiteRaw && !website_url) bad.push("website");
  if (fbRaw && !facebook_url) bad.push("facebook");
  const id_tags = [...new Set(getAll("id_tag").map((t) => clean(t, PROFILE_LIMITS.tag)).filter(Boolean))].slice(0, 3);
  const orgs = getAll("aff_org"), pos = getAll("aff_position"), ch = getAll("aff_chapter");
  const affiliations = orgs.slice(0, PROFILE_LIMITS.affiliations).flatMap((o, i) => {
    const org = clean(o, 80);
    return org ? [{ org, position: clean(pos[i], 60), chapter: clean(ch[i], 60) }] : [];
  });
  const on = (k: string) => get(k) === "on" || get(k) === "1";
  return {
    bad,
    row: {
      headline: clean(get("headline"), PROFILE_LIMITS.headline) || null, id_tags,
      about_business: clean(get("about_business"), PROFILE_LIMITS.text) || null,
      offerings: clean(get("offerings"), PROFILE_LIMITS.text) || null,
      looking_for: clean(get("looking_for"), PROFILE_LIMITS.text) || null,
      website_url, facebook_url, affiliations, show_affiliations: on("show_affiliations") && affiliations.length > 0,
      id_show_mobile: on("id_show_mobile"), id_show_website: on("id_show_website") && Boolean(website_url), id_show_facebook: on("id_show_facebook") && Boolean(facebook_url),
    },
  };
}

export type Affiliation = { org: string; position: string; chapter: string };

/** Cleans the affiliations list from the database (or a form): at most 6, each with an organisation name. */
export function cleanAffiliations(raw: unknown): Affiliation[] {
  if (!Array.isArray(raw)) return [];
  const t = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
  return raw.slice(0, 6).flatMap((a) => {
    const org = t(a?.org, 80);
    return org ? [{ org, position: t(a?.position, 60), chapter: t(a?.chapter, 60) }] : [];
  });
}

