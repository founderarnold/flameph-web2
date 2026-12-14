// Workshop Pilot Phase 8 (0052): the approved public-only feed of sponsor and ad cards for the other FLAME PH websites
// (MarketplacePH.com, NegosyoDepot.com, ManagersPizza.com) and the social media team. Same idea as the directory feed
// (/api/directory/listings): read only, public fields only. Each card is in it only after an admin shares that exact
// card by hand; any change to the card takes it out until it is shared again. Nothing is posted anywhere by this feed.
// No server-only imports here (used by the tests).

import { csv } from "@/lib/ad-metrics";

export type FeedRow = {
  campaign_id: string; kind: string; label: string; headline: string; body: string | null; cta: string; destination_url: string;
  image_path: string | null; image_alt: string | null; business_name: string; business_slug: string; business_category: string | null;
  business_city: string | null; business_province: string | null; event_title: string | null; event_slug: string | null;
  event_starts_at: string | null; event_city: string | null; placements: string[] | null; starts_at: string | null; ends_at: string | null; approved_at: string | null;
};

export type FeedItem = {
  id: string; label: "Workshop Sponsor" | "Advertisement"; headline: string; body: string | null; cta: string; link: string;
  image: string | null; image_alt: string; business: { name: string; page: string; category: string | null; city: string | null; province: string | null };
  event: { title: string; page: string; starts_at: string | null; city: string | null } | null; shows_until: string | null; shared_at: string | null;
};

/** Public fields only. A paid advertisement never carries an event (no sponsor credit). */
export function toFeedItem(r: FeedRow, site: string, media: (p: string | null) => string | null): FeedItem {
  const sponsor = r.kind === "workshop_sponsor";
  return {
    id: r.campaign_id,
    label: sponsor ? "Workshop Sponsor" : "Advertisement",
    headline: r.headline, body: r.body, cta: r.cta, link: r.destination_url,
    image: media(r.image_path), image_alt: r.image_alt || r.business_name,
    business: { name: r.business_name, page: `${site}/members/${encodeURIComponent(r.business_slug)}`, category: r.business_category, city: r.business_city, province: r.business_province },
    event: sponsor && r.event_title && r.event_slug ? { title: r.event_title, page: `${site}/workshops/${encodeURIComponent(r.event_slug)}`, starts_at: r.event_starts_at, city: r.event_city } : null,
    shows_until: r.ends_at, shared_at: r.approved_at,
  };
}

export const FEED_NOTE = "Approved FLAME PH sponsor and ad cards, public fields only. Show each card with its label (Workshop Sponsor or Advertisement). An Advertisement is never a sponsor. Do not change the text or link. Posting on another site or channel still needs the editorial checklist and a person to post it.";

export function feedCsv(items: FeedItem[]) {
  return csv([
    ["label", "business", "headline", "text", "button", "link", "picture", "picture description", "business page", "event", "event page", "event date", "shows until"],
    ...items.map((i) => [i.label, i.business.name, i.headline, i.body ?? "", i.cta, i.link, i.image ?? "", i.image_alt, i.business.page, i.event?.title ?? "", i.event?.page ?? "", i.event?.starts_at ?? "", i.shows_until ?? ""]),
  ]);
}
