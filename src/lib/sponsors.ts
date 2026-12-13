// Sponsor an Event (Workshop Pilot Phase 5, migrations 0046 + 0049): words, steps and small helpers shared by the
// public page, the sponsor's own application page, Admin > Sponsors and the tests. No server-only imports here.

export const SPONSOR_TIERS = {
  community: { label: "Community Sponsor", text: "Support a local workshop with cash or agreed in-kind items. Your business is thanked at the event and in the agreed posts." },
  kiosk_demo: { label: "Kiosk & Demo Sponsor", text: "A booth at the event to show or demo your products and services. Sampling or selling only where the venue allows it." },
  featured: { label: "Featured Event Sponsor", text: "The main sponsor of one event, with the placements and dates written in your offer." },
} as const;
export type SponsorTier = keyof typeof SPONSOR_TIERS;

export const CONTRIBUTIONS = { cash: "Cash", in_kind: "In-kind (products, food, materials, services)", both: "Both cash and in-kind" } as const;
export type Contribution = keyof typeof CONTRIBUTIONS;

/** The main path, in order. Declined, Cancelled and Withdrawn end it early. */
export const SPONSOR_STEPS = ["applied", "under_review", "offer_sent", "confirmed", "delivered"] as const;
export const SPONSOR_STATUS: Record<string, { label: string; text: string; tone: "info" | "ok" | "warn" | "muted" }> = {
  applied: { label: "Applied", text: "We received your application. Applying is free and does not reserve a kiosk or ad slot.", tone: "info" },
  under_review: { label: "Under review", text: "A FLAME PH coordinator is reviewing your application.", tone: "info" },
  offer_sent: { label: "Offer sent", text: "We sent you an offer. Read it, then accept or decline it.", tone: "warn" },
  confirmed: { label: "Confirmed", text: "The FLAME PH team approved your sponsorship. Any kiosk is now yours.", tone: "ok" },
  delivered: { label: "Delivered", text: "Done. Thank you for supporting local entrepreneurs.", tone: "ok" },
  declined: { label: "Declined", text: "This application was not approved this time. You can apply for another event.", tone: "muted" },
  cancelled: { label: "Cancelled", text: "This sponsorship was cancelled. The cancellation terms in your accepted offer apply.", tone: "muted" },
  withdrawn: { label: "Withdrawn", text: "You withdrew this application.", tone: "muted" },
};
export const statusLabel = (s: string) => SPONSOR_STATUS[s]?.label ?? s;

/** Where an application is on the main path (0-4), or -1 when it ended early. */
export const stepIndex = (status: string) => SPONSOR_STEPS.indexOf(status as (typeof SPONSOR_STEPS)[number]);

/** The places a sponsor can be shown, so an offer names exact placements. This release builds FLAMEPH.org placements
 *  only; the other sites and channels are done by hand from the editorial checklist (later step). */
export const DELIVERABLE_CHANNELS = {
  event_meet_sponsors: "FLAMEPH.org event page: Meet the Sponsors",
  home_sponsor_spotlight: "FLAMEPH.org homepage: Workshop Sponsor Spotlight",
  chapter_locality: "FLAMEPH.org chapter / city page",
  events_list_block: "FLAMEPH.org Workshops / Events & Expos list",
  kiosk: "Kiosk at the event",
  facebook: "FLAME PH Facebook",
  negosyo_tv: "Negosyo TV on YouTube",
  marketplaceph: "MarketplacePH.com",
  negosyodepot: "NegosyoDepot.com",
  managerspizza: "ManagersPizza.com",
  other: "Other (write it out)",
} as const;
export type DeliverableChannel = keyof typeof DELIVERABLE_CHANNELS;
export type Deliverable = { channel: DeliverableChannel; what: string; starts?: string | null; ends?: string | null };

const ymd = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** Read the offer rows from the admin form (channel_N, what_N, starts_N, ends_N). Empty rows are skipped. */
export function deliverablesFromForm(get: (k: string) => string, rows = 8): Deliverable[] {
  const out: Deliverable[] = [];
  for (let i = 0; i < rows; i++) {
    const channel = get(`channel_${i}`) as DeliverableChannel;
    const what = get(`what_${i}`).trim().slice(0, 200);
    if (!(channel in DELIVERABLE_CHANNELS) || !what) continue;
    const starts = ymd(get(`starts_${i}`)), ends = ymd(get(`ends_${i}`));
    out.push({ channel, what, starts, ends: ends && starts && ends < starts ? starts : ends });
  }
  return out;
}

/** Stored deliverables, read safely (old or odd rows show as written, never crash the page). */
export function readDeliverables(v: unknown): Deliverable[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x) => x && typeof x === "object").map((x) => {
    const r = x as Record<string, unknown>;
    const channel = (typeof r.channel === "string" ? r.channel : typeof r.placement === "string" ? r.placement : "other") as DeliverableChannel;
    return { channel, what: typeof r.what === "string" ? r.what : "", starts: ymd(r.starts), ends: ymd(r.ends) };
  });
}
export const channelLabel = (c: string) => (DELIVERABLE_CHANNELS as Record<string, string>)[c] ?? c;

/** "₱2,500.00" from centavos. */
export const peso = (centavos: number | null | undefined) =>
  centavos == null ? null : `₱${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "2,500" or "2500.50" typed by a coordinator -> centavos. Empty -> null. Bad -> NaN. */
export function centavosFromText(v: string): number | null {
  const t = v.replace(/[₱,\s]/g, "");
  if (!t) return null;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return NaN;
  return Math.round(Number(t) * 100);
}

/** A promotion link must be a full https address. */
export const safeHttps = (v: string) => {
  const t = v.trim();
  if (!t) return null;
  try { const u = new URL(t); return u.protocol === "https:" && t.length <= 500 ? u.toString() : undefined; } catch { return undefined; }
};

/** Money notice, the same rule as the rest of FLAME PH: this site never takes payment. */
export const SPONSOR_MONEY_NOTICE = "No payment is made on this website. Applying is free and holds no kiosk or ad slot. If an offer includes cash, FLAME PH sends written payment instructions and an official receipt after final approval.";

/** Database refusals in plain words. */
export const SPONSOR_ERRORS: Record<string, string> = {
  not_signed_in: "Please sign up or log in first.",
  sponsor_off: "Sponsor applications are not open yet.",
  not_verified: "Please confirm your email address first. You can ask for a new link in Account.",
  not_your_business: "Choose one of your own business listings.",
  event_closed: "This event is no longer open for sponsors.",
  outside_pilot: "This pilot covers NCR, CALABARZON and Central Luzon only for now.",
  already_applied: "Your business already has an open application for this event or area.",
  bad_url: "The promotion link must start with https://",
  bad_input: "Please check the details and try again.",
  bad_date: "Please choose a date in the future.",
  bad_status: "This application has moved on. Refresh the page to see where it is now.",
  not_allowed: "You cannot open or change this application.",
  offer_closed: "This offer is no longer open. Refresh to see the latest offer.",
  offer_expired: "The time to answer this offer has passed. Contact your coordinator for a new one.",
  offer_changed: "The offer changed while you were reading it. Please read the new version before accepting.",
  offer_not_accepted: "The sponsor has not accepted the newest offer yet.",
  no_kiosk_free: "No free venue-approved kiosk fits this sponsor's needs. Add or approve a kiosk first, or send an offer without a kiosk.",
  kiosk_needs_event: "A kiosk can only be offered for a specific event.",
  kiosk_given: "This kiosk is already given to a confirmed sponsor, so it cannot be removed.",
  kiosks_off: "Kiosks are switched off in Admin > Settings.",
  no_event: "This application is not for a specific event.",
  must_agree: "Please tick the box to accept the exact offer and its terms.",
  no_business: "Add your business listing first, then apply.",
  preview_copy: "This is a preview copy of the site, so no notice was sent.",
};
export const sponsorErrorKey = (message: string | undefined | null) =>
  Object.keys(SPONSOR_ERRORS).sort((a, b) => b.length - a.length).find((k) => message?.includes(k)) ?? "bad_input";
export const sponsorError = (key: string | undefined | null) => (key && SPONSOR_ERRORS[key]) || "Something went wrong. Please try again.";

/** The sponsor page with an event (or city) already chosen, landing on the form. */
export const applyHref = (opts: { event?: string | null; city?: string | null }) => {
  const q = new URLSearchParams();
  if (opts.event) q.set("event", opts.event);
  if (opts.city) q.set("city", opts.city);
  const s = q.toString();
  return `/get-involved/sponsor-event${s ? `?${s}` : ""}#apply`;
};
