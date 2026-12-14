// Workshop Pilot Phase 8 (migration 0052): the editorial checklist for promoting sponsors and advertisers across the
// FLAME PH ecosystem. The website only KEEPS the list: nothing is ever posted automatically. A person (the deliverable
// owner) posts by hand after an admin approves the content, then adds the link to the live post as evidence.
// No server-only imports here (used by the tests).

import { DELIVERABLE_CHANNELS, channelLabel } from "@/lib/sponsors";

/** The four websites and the official channels, grouped for the checklist. Keys match the offer's deliverables. */
export const PROMO_GROUPS = [
  { key: "flameph", label: "FLAMEPH.org", channels: ["event_meet_sponsors", "home_sponsor_spotlight", "chapter_locality", "events_list_block", "kiosk"] },
  { key: "marketplaceph", label: "MarketplacePH.com", channels: ["marketplaceph"] },
  { key: "negosyodepot", label: "NegosyoDepot.com", channels: ["negosyodepot"] },
  { key: "managerspizza", label: "ManagersPizza.com", channels: ["managerspizza"] },
  { key: "facebook", label: "FLAME PH Facebook", channels: ["facebook"] },
  { key: "negosyo_tv", label: "Negosyo TV on YouTube", channels: ["negosyo_tv"] },
  { key: "other", label: "Other official channels", channels: ["other"] },
] as const;

export const PROMO_CHANNELS = Object.keys(DELIVERABLE_CHANNELS) as (keyof typeof DELIVERABLE_CHANNELS)[];
export const promoGroup = (channel: string) => PROMO_GROUPS.find((g) => (g.channels as readonly string[]).includes(channel)) ?? PROMO_GROUPS[PROMO_GROUPS.length - 1];
export const promoChannelLabel = (channel: string, name?: string | null) => (channel === "other" && name ? `Other: ${name}` : channelLabel(channel));

/** Promised, scheduled and delivered are always shown apart. */
export const PROMO_STATUS = {
  promised: { label: "Promised", text: "In the accepted offer (or added by an admin). Not planned yet.", tone: "info" },
  scheduled: { label: "Scheduled", text: "Content approved, a person and a date are set. Not posted yet.", tone: "warn" },
  delivered: { label: "Delivered", text: "Posted or shown. The evidence link proves it.", tone: "ok" },
  cancelled: { label: "Cancelled", text: "Will not happen. The reason is written down.", tone: "muted" },
} as const;
export type PromoStatus = keyof typeof PROMO_STATUS;
export const PROMO_STATUSES = Object.keys(PROMO_STATUS) as PromoStatus[];
export const promoStatusLabel = (s: string) => (PROMO_STATUS as Record<string, { label: string }>)[s]?.label ?? s;

export const PROMO_ERRORS: Record<string, string> = {
  not_allowed: "You cannot change this item.",
  not_found: "That item was not found.",
  bad_status: "That step is not possible from the item's current status.",
  bad_input: "Please check the fields and try again.",
  bad_date: "Please choose a valid date (a delivered date cannot be in the future).",
  needs_plan: "Set the deliverable owner and the date first.",
  needs_approval: "An admin must approve the content first. Approving never posts anything.",
  needs_evidence: "Add the evidence link: the full https:// address of the live post, page or video.",
  needs_reason: "Write the reason for cancelling.",
};
export const promoErrorKey = (message: string | undefined | null) =>
  Object.keys(PROMO_ERRORS).sort((a, b) => b.length - a.length).find((k) => message?.includes(k)) ?? "bad_input";
export const promoError = (key: string | undefined | null) => (key && PROMO_ERRORS[key]) || "Something went wrong. Please try again.";

export type PromoItem = {
  id: string; application_id: string | null; campaign_id: string | null; business_name: string; business_slug: string; kind: string; tier: string | null;
  event_title: string | null; event_starts_at: string | null; source: string; channel: string; channel_name: string | null; what: string;
  window_starts: string | null; window_ends: string | null; status: PromoStatus; owner_name: string | null; scheduled_for: string | null;
  content_approved_at: string | null; delivered_on: string | null; evidence_url: string | null; note: string | null; updated_at: string;
};

/** What the item needs next, in one line. */
export function promoNext(i: Pick<PromoItem, "status" | "owner_name" | "scheduled_for" | "content_approved_at">) {
  if (i.status === "promised") {
    const need = [!i.owner_name && "owner", !i.scheduled_for && "date", !i.content_approved_at && "admin approval"].filter(Boolean);
    return need.length ? `Needs ${need.join(", ")}` : "Ready: mark Scheduled";
  }
  if (i.status === "scheduled") return "After posting: add the evidence link and mark Delivered";
  return "";
}

/** "14 Dec 2026" for a yyyy-mm-dd date. */
export const ymdLabel = (v: string | null | undefined) =>
  v ? new Date(`${v}T00:00:00+08:00`).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", day: "numeric", month: "short", year: "numeric" }) : "";
export const windowLabel = (a?: string | null, b?: string | null) => (a && b ? (a === b ? ymdLabel(a) : `${ymdLabel(a)} to ${ymdLabel(b)}`) : a ? `from ${ymdLabel(a)}` : b ? `until ${ymdLabel(b)}` : "");
