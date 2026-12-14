// Campaign builder (Workshop Pilot Phase 6, migration 0050): one system, two labels (Workshop Sponsor and
// Advertisement). Words, limits and small helpers shared by the owner's builder, Admin > Sponsors > Campaigns, the
// card component and the tests. No imports (loaded directly by the tests).

export const CAMPAIGN_KINDS = {
  workshop_sponsor: { label: "Workshop Sponsor", text: "For a confirmed sponsor of a FLAME PH workshop or event. Shows only in the places and dates written in the offer you accepted." },
  paid_ad: { label: "Advertisement", text: "A paid card for your business. It is always labelled Advertisement and never shows as a sponsor. The FLAME PH team quotes the package before approval." },
} as const;
export type CampaignKind = keyof typeof CAMPAIGN_KINDS;
export const kindLabel = (k: string) => (CAMPAIGN_KINDS as Record<string, { label: string }>)[k]?.label ?? k;

/** Every place a card may show, in owner words. kiosk_qr is the sponsor's kiosk QR page (later phase). */
export const CAMPAIGN_PLACEMENTS: Record<string, { label: string; sponsorOnly: boolean; needsEvent: boolean }> = {
  event_meet_sponsors: { label: "Event page: Meet the Sponsors", sponsorOnly: true, needsEvent: true },
  home_sponsor_spotlight: { label: "Homepage: Workshop Sponsor Spotlight", sponsorOnly: true, needsEvent: false },
  chapter_locality: { label: "Chapter and city pages", sponsorOnly: false, needsEvent: false },
  events_list_block: { label: "Workshops and Events & Expos lists", sponsorOnly: false, needsEvent: false },
  directory_slot: { label: "Business Directory slot (labelled, outside the normal results)", sponsorOnly: false, needsEvent: false },
  kiosk_qr: { label: "Your kiosk's QR page at the event", sponsorOnly: true, needsEvent: true },
};
export const placementLabel = (p: string) => CAMPAIGN_PLACEMENTS[p]?.label ?? p;
/** Places that use the card's cities and provinces. Event places belong to the event; the homepage is for the whole
 *  site (Phase 7), so its Sponsor Spotlight is saved without an area. */
export const usesArea = (p: string) => !!CAMPAIGN_PLACEMENTS[p] && !CAMPAIGN_PLACEMENTS[p].needsEvent && p !== "home_sponsor_spotlight";
export const SPONSOR_ONLY = Object.keys(CAMPAIGN_PLACEMENTS).filter((k) => CAMPAIGN_PLACEMENTS[k].sponsorOnly);
/** Offer deliverable channel (Phase 5) for a placement: the kiosk QR page is part of the "Kiosk at the event" item. */
export const offerChannel = (placement: string) => (placement === "kiosk_qr" ? "kiosk" : placement);

export const CAMPAIGN_STATUS: Record<string, { label: string; text: string; tone: "info" | "ok" | "warn" | "muted" }> = {
  draft: { label: "Draft", text: "Only you can see this. Check the preview, then send it for review.", tone: "info" },
  submitted: { label: "Waiting for review", text: "The FLAME PH team checks your card, your listing and the link before it can show.", tone: "warn" },
  approved: { label: "Approved", text: "Your card can show in its places and dates while the placement is switched on.", tone: "ok" },
  paused: { label: "Paused", text: "Your card is not showing right now.", tone: "warn" },
  rejected: { label: "Not approved", text: "Read the note from the FLAME PH team, change the card and send it again.", tone: "muted" },
  ended: { label: "Ended", text: "The end date passed. Make a new campaign to show it again.", tone: "muted" },
};
export const campaignStatusLabel = (s: string) => CAMPAIGN_STATUS[s]?.label ?? s;

export const PAUSE_REASONS: Record<string, string> = {
  owner: "You paused it. You can resume it any time.",
  admin: "The FLAME PH team paused it.",
  asset_unpublished: "Paused automatically: your listing, mini-website, product or picture is no longer public. Make it public again, then ask the FLAME PH team to resume it (or edit and send it again).",
  destination_invalid: "Paused automatically: the link no longer goes to one of your business's public pages. Edit the card and choose a link again.",
  sponsor_ended: "Paused automatically: the sponsorship is no longer confirmed.",
  checks_failed: "Paused automatically: a check failed. See the list below.",
};

/** Package names (the same rows as ad_packages in 0050), for showing a stored package key in words. */
export const PACKAGE_LABELS: Record<string, string> = {
  sponsor_community: "Community Sponsor", sponsor_kiosk_demo: "Kiosk & Demo Sponsor", sponsor_featured: "Featured Event Sponsor",
  ad_local: "Local Advertisement", ad_events: "Events Advertisement", ad_directory: "Directory Advertisement",
};
export const packageLabel = (k: string | null | undefined) => (k ? PACKAGE_LABELS[k] ?? k : "None");

export const SOURCE_KINDS = { listing: "Your business listing", minisite: "One of your published mini-websites", product: "One product or service on your listing" } as const;
export type SourceKind = keyof typeof SOURCE_KINDS;

export const ROTATION_POLICIES = {
  weighted: "Share the slot by rotation share (1 to the package's maximum)",
  equal: "Equal turns with every other card in the slot",
  pinned: "Always first in its slot (Featured Event Sponsor only)",
} as const;

/** Text limits, the same as the database. */
export const LIMITS = { headline: [3, 60], body: [0, 140], cta: [2, 24], alt: [0, 160] } as const;
export const CTA_SUGGESTIONS = ["View products", "Visit our page", "Order now", "Book a consult", "See the menu", "Learn more"];

/** Checks (0050 ad_campaign_problems) and refusals in plain words. */
export const CAMPAIGN_ERRORS: Record<string, string> = {
  not_signed_in: "Please sign up or log in first.",
  campaigns_off: "The campaign builder is not open yet.",
  not_verified: "Please confirm your email address first. You can ask for a new link in Account.",
  not_your_business: "Choose one of your own business listings.",
  not_owner: "This card's listing now belongs to someone else.",
  business_not_public: "Your business listing is not public on the directory. Finish and publish it first.",
  source_unpublished: "The mini-website or product you chose is not public (any more). Publish it or choose another.",
  image_not_public: "Choose one of the pictures already public on your listing (logo, cover, photos or a product photo).",
  destination_not_allowed: "The button must go to one of your business's own public pages listed in the builder.",
  bad_dates: "Check the dates: the end must be after the start and in the future.",
  bad_text: "Check the words: headline 3 to 60 letters, short text up to 140, button 2 to 24.",
  no_placement: "Choose at least one place for your card.",
  bad_placement: "Choose places from the list.",
  bad_area: "Choose cities and provinces from the list.",
  outside_pilot: "This pilot covers NCR, CALABARZON and Central Luzon only for now.",
  sponsor_only_placement: "That place is only for confirmed Workshop Sponsors. Advertisements never show there.",
  package_missing: "Choose a package.",
  placement_not_in_package: "One of the places is not included in your package.",
  too_many_areas: "Too many cities or provinces for this package.",
  rotation_not_in_package: "That rotation share or pinning is more than the package allows.",
  package_not_for_tier: "The package does not match the sponsor tier in your accepted offer.",
  not_a_confirmed_sponsor: "A Workshop Sponsor card needs a sponsorship the FLAME PH team has confirmed.",
  placement_not_in_offer: "Each place and date must be in the offer you accepted. Check the dates written in your offer.",
  event_mismatch: "The card must stay with the event you sponsor.",
  event_unpublished: "The event is no longer published.",
  needs_event: "Meet the Sponsors and kiosk QR need a sponsored event.",
  ended: "The end date has passed.",
  kind_locked: "A campaign's type cannot change. Make a new campaign instead.",
  owner_locked: "A campaign's business cannot change. Make a new campaign instead.",
  bad_status: "This campaign has moved on. Refresh the page to see where it is now.",
  not_allowed: "You cannot open or change this campaign.",
  not_found: "Campaign not found.",
  reason_needed: "Please write the reason, so the owner knows what to change.",
  checks_failed: "A check fails for this card right now. Fix it first (see the list of checks).",
  reports_off: "Numbers are not shown to owners yet.",
  bad_input: "Please check the details and try again.",
};
export const campaignErrorKey = (message: string | undefined | null) =>
  Object.keys(CAMPAIGN_ERRORS).sort((a, b) => b.length - a.length).find((k) => message?.includes(k)) ?? "bad_input";
export const campaignError = (key: string | undefined | null) => (key && CAMPAIGN_ERRORS[key]) || "Something went wrong. Please try again.";

/** Builder data (0050 campaign_builder_options). */
export type BuilderBusiness = {
  id: string; name: string; slug: string; sector: string | null; city: string | null; province: string | null;
  sources: { kind: SourceKind; ref: string | null; title: string; category: string | null }[];
  images: { key: string; kind: string; label: string; path: string }[];
  destinations: { key: string; label: string; url: string }[];
};
export type BuilderSponsorship = {
  application_id: string; business_id: string; kind: "event" | "area"; status: string; tier: string; package: string;
  event_id: string | null; event_title: string | null; event_starts_at: string | null; city_code: string | null;
  deliverables: { channel?: string; placement?: string; what?: string; starts?: string | null; ends?: string | null }[];
};
export type BuilderPackage = { key: string; kind: CampaignKind; label: string; sponsor_tier: string | null; placements: string[]; max_weight: number; allow_pinned: boolean; max_areas: number };
export type BuilderOptions = { on: boolean; verified: boolean; not_public_count: number; businesses: BuilderBusiness[]; sponsorships: BuilderSponsorship[]; packages: BuilderPackage[] };

/** The places a sponsorship may use: the FLAMEPH.org placements named in the accepted offer, within the package. */
export function sponsorPlacements(s: BuilderSponsorship, pkg: BuilderPackage | undefined): string[] {
  const named = new Set(s.deliverables.map((d) => d.channel ?? d.placement ?? ""));
  return Object.keys(CAMPAIGN_PLACEMENTS).filter((p) => named.has(offerChannel(p)) && (!pkg || pkg.placements.includes(p))
    && (!CAMPAIGN_PLACEMENTS[p].needsEvent || !!s.event_id));
}

/** The earliest start and latest end the offer allows for these placements (YYYY-MM-DD, Manila), for the date hints. */
export function offerWindow(s: BuilderSponsorship, placements: string[]): { starts: string | null; ends: string | null } {
  const items = s.deliverables.filter((d) => placements.includes((d.channel ?? d.placement) === "kiosk" ? "kiosk_qr" : (d.channel ?? d.placement ?? "")));
  const ymd = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const starts = items.map((d) => ymd(d.starts)).filter(Boolean) as string[];
  const ends = items.map((d) => ymd(d.ends)).filter(Boolean) as string[];
  return { starts: starts.length ? starts.sort().at(-1)! : null, ends: ends.length ? ends.sort()[0] : null };
}

const clip = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^[0-9]{10}$/;
export const isUuid = (v: string) => UUID.test(v);

/** "2027-01-10" (Manila) -> ISO at the start (or end) of that day; empty -> null; bad -> undefined. */
export function manilaDay(v: string, end = false): string | null | undefined {
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const t = new Date(`${v}T${end ? "23:59:00" : "00:00:00"}+08:00`);
  return Number.isNaN(t.getTime()) ? undefined : t.toISOString();
}
export const toManilaDay = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }) : "";

/** Read the builder form into the database input (0050 campaign_save p_input). The database checks everything again. */
export function campaignInputFromForm(get: (k: string) => string, getAll: (k: string) => string[]) {
  const kind = get("kind") as CampaignKind;
  const [sourceKind, sourceRef] = (get("source") || "listing:").split(":");
  const places = getAll("placement").filter((p) => p in CAMPAIGN_PLACEMENTS).slice(0, 6);
  const areas = getAll("area").map((a) => a.trim()).filter((a) => /^(region|province|city):[0-9]{10}$/.test(a)).slice(0, 10);
  const category = clip(get("category"), 80) || null;
  const placements: { placement: string; region_code?: string; province_code?: string; city_code?: string; category?: string | null }[] = [];
  for (const placement of places) {
    // Event-only places and the homepage have no area (Phase 7: the homepage is for the whole site).
    if (!usesArea(placement) || areas.length === 0) { placements.push({ placement, category }); continue; }
    for (const a of areas) {
      const [level, code] = a.split(":");
      if (!CODE.test(code)) continue;
      placements.push({ placement, [`${level}_code`]: code, category });
    }
  }
  const starts = manilaDay(get("starts")), ends = manilaDay(get("ends"), true);
  return {
    ok: (kind === "workshop_sponsor" || kind === "paid_ad") && UUID.test(get("business_id")) && starts !== undefined && ends !== undefined,
    input: {
      business_id: get("business_id"), kind,
      application_id: kind === "workshop_sponsor" ? get("application_id") || null : null,
      package: kind === "paid_ad" ? get("package") || null : null,
      source_kind: sourceKind in SOURCE_KINDS ? sourceKind : "listing",
      source_ref: sourceKind === "listing" ? null : sourceRef || null,
      image_path: get("image_path") || null,
      image_alt: clip(get("image_alt"), LIMITS.alt[1]) || null,
      headline: clip(get("headline"), LIMITS.headline[1]),
      body: clip(get("body"), LIMITS.body[1]) || null,
      cta: clip(get("cta"), LIMITS.cta[1]),
      destination_url: get("destination_url"),
      starts_at: starts ?? null, ends_at: ends ?? null,
      placements,
    },
  };
}

/** The areas stored on a campaign's placements, back as form values ("city:0402109000"). */
export function areasFromPlacements(rows: { region_code: string | null; province_code: string | null; city_code: string | null }[]) {
  const out = new Set<string>();
  for (const r of rows) {
    if (r.city_code) out.add(`city:${r.city_code}`);
    else if (r.province_code) out.add(`province:${r.province_code}`);
    else if (r.region_code) out.add(`region:${r.region_code}`);
  }
  return [...out];
}

/** A card as served (0050 campaign_cards / campaign_detail.card). Only public listing fields; never contacts. */
export type CampaignCardData = {
  label: string; headline: string; body: string | null; cta: string; destination_url: string; image_path: string | null; image_alt: string | null;
  business_name: string; business_category?: string | null; business_city: string | null; business_province: string | null;
  source_title?: string | null; kiosk_label?: string | null; kiosk_map_url?: string | null;
};
export const cardPlace = (c: Pick<CampaignCardData, "business_city" | "business_province">) => [c.business_city, c.business_province].filter(Boolean).join(", ");
/** Our own pages open in the same tab; the business's outside pages open in a new tab. */
export const isOwnSite = (url: string) => { try { const h = new URL(url).hostname; return h === "flameph.org" || h.endsWith(".flameph.org"); } catch { return false; } };
