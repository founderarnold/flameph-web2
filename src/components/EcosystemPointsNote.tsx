import Link from "next/link";
import { ECOSYSTEM_SITES } from "@/lib/ecosystem-points";

/**
 * One FLAME PH points balance across the ecosystem (owner, 21 Dec 2026). The same words appear on NegosyoDepot,
 * MarketplacePH and Manager's Pizza, so members see one points system everywhere.
 * "Share and earn" (0063) says "coming soon" until the owner turns it on in Admin > Share and earn; then it links to it.
 */
export function EcosystemPointsNote({ compact = false, live = false }: { compact?: boolean; live?: boolean }) {
  return (
    <section className={compact ? "mt-3 rounded-xl bg-bg-soft p-3 text-sm" : "card p-5"} data-ecosystem-points>
      <h2 className={compact ? "font-bold text-primary" : "text-xl font-extrabold"}>One points balance for the whole FLAME PH ecosystem</h2>
      <p className="mt-1 text-muted">
        Your FLAME PH reward points are the same points on{" "}
        {ECOSYSTEM_SITES.map((s, i) => (
          <span key={s.url}>
            <a href={s.url} className="font-semibold text-primary underline">{s.name}</a>
            {i < ECOSYSTEM_SITES.length - 2 ? ", " : i === ECOSYSTEM_SITES.length - 2 ? " and " : ""}
          </span>
        ))}
        . Earn them on any of these sites and use them anywhere in the ecosystem. Levels, by points earned: Bronze (start), Silver (50), Gold (100), Platinum (300), Diamond (750) and Black Diamond (1,500).
      </p>
      {live ? (
        <p className="mt-2" data-share-earn="live">
          <b>Ibahagi at kumita.</b>{" "}
          <span className="text-muted">Share offers from fellow members and earn points for verified visits and completed sales. </span>
          <Link href="/account/rewards/share" className="font-semibold text-primary underline">See the offers</Link>
        </p>
      ) : (
        <p className="mt-2" data-share-earn>
          <b>Share and earn (coming soon).</b>{" "}
          <span className="text-muted">Members on higher membership tiers will be able to offer points to FLAME PH members who share links to their products and services.</span>
        </p>
      )}
    </section>
  );
}
