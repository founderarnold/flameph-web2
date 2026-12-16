import { PROMO_STATUS, promoChannelLabel, promoGroup, windowLabel, ymdLabel, type PromoStatus } from "@/lib/promotion";

// Workshop Pilot Phase 8 (0052): the sponsor's own promotion recap. Promised, Scheduled and Delivered are shown apart;
// a delivered item links to its evidence (the live post, page or video). No numbers promised, no attendee details.

export type RecapItem = { channel: string; channel_name: string | null; what: string; window_starts: string | null; window_ends: string | null;
  status: PromoStatus; scheduled_for: string | null; delivered_on: string | null; evidence_url: string | null };

export function PromoRecap({ items }: { items: RecapItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="card space-y-4 p-5">
      <h2 className="text-lg font-extrabold">Your promotion recap</h2>
      <p className="text-sm text-muted">What your accepted offer promised, and where each item is. FLAME PH posts by hand after checking each item; this page never posts anything. No reach or sales is promised.</p>
      {(["promised", "scheduled", "delivered"] as PromoStatus[]).map((st) => {
        const list = items.filter((i) => i.status === st);
        return (
          <section key={st} aria-label={PROMO_STATUS[st].label}>
            <h3 className="font-extrabold">{PROMO_STATUS[st].label} ({list.length})</h3>
            {list.length === 0 ? <p className="text-sm text-muted">None.</p> : (
              <ul className="mt-1 space-y-2">
                {list.map((i, n) => (
                  <li key={n} className="rounded-xl bg-bg-soft p-3 text-sm">
                    <span className="block font-semibold [overflow-wrap:anywhere]">{promoGroup(i.channel).label} · {promoChannelLabel(i.channel, i.channel_name)}</span>
                    <span className="block [overflow-wrap:anywhere]">{i.what}</span>
                    {windowLabel(i.window_starts, i.window_ends) && <span className="block text-muted">Agreed: {windowLabel(i.window_starts, i.window_ends)}</span>}
                    {st === "scheduled" && i.scheduled_for && <span className="block">Planned for {ymdLabel(i.scheduled_for)}</span>}
                    {st === "delivered" && <span className="block">Delivered {ymdLabel(i.delivered_on)}{i.evidence_url && <> · <a href={i.evidence_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-primary underline">See it live<span className="sr-only"> (opens in a new tab)</span></a></>}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
