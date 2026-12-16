import Link from "next/link";
import { CampaignCard } from "@/components/sponsors/CampaignCard";
import { mediaUrl } from "@/lib/content";
import { cardPlace } from "@/lib/campaigns";
import { eventSponsorCredits, placementCards, type ServedCard } from "@/lib/placements-server";
import { listingHref, tierLabel } from "@/lib/placements";
import { SlotMetrics } from "@/components/sponsors/SlotMetrics";

// Workshop Pilot Phase 7: the only way sponsor and ad cards appear on public pages. Every slot uses the same
// CampaignCard (Phase 6), so what the owner previewed is what visitors see. An empty or switched-off slot renders
// NOTHING: no heading, no gap. No pop-ups, no autoplay, nothing sticky; each card keeps a fixed picture space and
// always shows its "Workshop Sponsor" or "Advertisement" label.
// Phase 8 (0052): each card carries data-campaign, and SlotMetrics counts views and clicks (numbers only).

/** A labelled group of cards. Renders nothing when there are no cards. */
export function PlacementSlot({ id, kicker, title, intro, cards, className = "" }: {
  id: string; kicker: string; title?: string; intro?: string; cards: ServedCard[]; className?: string;
}) {
  if (cards.length === 0) return null;
  // The slot id is the placement key written with dashes ("home-sponsor-spotlight" = home_sponsor_spotlight).
  const placement = id.replace(/-/g, "_");
  return (
    <section aria-labelledby={`${id}-h`} className={`min-w-0 ${className}`} data-placement={id}>
      <p id={`${id}-h`} className="font-display text-sm font-extrabold uppercase tracking-[.12em] text-flame-strong">{kicker}</p>
      {title && <p className="mt-1 text-xl font-extrabold text-primary sm:text-2xl">{title}</p>}
      {intro && <p className="mt-1 max-w-3xl text-sm text-muted">{intro}</p>}
      <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => <li key={c.campaign_id} className="min-w-0" data-campaign={c.campaign_id}><CampaignCard card={c} imageSrc={mediaUrl(c.image_path)} headingLevel={3} /></li>)}
      </ul>
      <SlotMetrics placement={placement} />
    </section>
  );
}

/**
 * Event page "Meet the Sponsors" (after the event details and the register box). Two separate parts:
 * 1. the sponsors' approved cards for this event (Featured first, never an Advertisement), and
 * 2. the standard credit: EVERY confirmed sponsor the accepted offer names for the event page, with a link to their
 *    public FLAME PH page and their kiosk, whether or not they have a card. Renders nothing when there is neither.
 */
export async function MeetTheSponsors({ eventId }: { eventId: string }) {
  const [list, credits] = await Promise.all([placementCards("event_meet_sponsors", { event: eventId, limit: 6 }), eventSponsorCredits(eventId)]);
  if (list.length === 0 && credits.length === 0) return null;
  return (
    <section aria-labelledby="meet-sponsors-h" className="mt-10 min-w-0 border-t border-line pt-8" data-placement="event_meet_sponsors">
      <h2 id="meet-sponsors-h" className="text-2xl font-extrabold">Meet the Sponsors</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted">These local businesses help keep this workshop free for participants. FLAME PH does not sell their products or handle any payment.</p>
      {list.length > 0 && (
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((c) => <li key={c.campaign_id} className="min-w-0" data-campaign={c.campaign_id}><CampaignCard card={c} imageSrc={mediaUrl(c.image_path)} headingLevel={3} /></li>)}
        </ul>
      )}
      {list.length > 0 && <SlotMetrics placement="event_meet_sponsors" />}
      {credits.length > 0 && (
        <div className="mt-6">
          <h3 className="text-lg font-extrabold">Thank you to our sponsors</h3>
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {credits.map((s) => (
              <li key={s.business_slug} className="card min-w-0 p-4">
                <p className="text-xs font-extrabold uppercase tracking-wide text-flame-strong">Workshop Sponsor · {tierLabel(s.tier)}</p>
                <Link href={listingHref(s.business_slug)} className="mt-1 inline-flex min-h-11 items-center font-bold text-primary underline [overflow-wrap:anywhere]">{s.business_name}</Link>
                {cardPlace(s) && <p className="text-sm text-muted">{cardPlace(s)}</p>}
                {s.kiosk_label && (
                  <p className="mt-1 text-sm font-semibold">
                    Find them at {s.kiosk_label}
                    {s.kiosk_map_url && <> · <a href={s.kiosk_map_url} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center text-primary underline">Map<span className="sr-only"> of {s.kiosk_label} (opens in a new tab)</span></a></>}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
