import type { AppKey } from "@/lib/ecosystem";
import { PlatformList } from "./PlatformList";

/**
 * The "One FLAME PH ecosystem" strip at the top of the footer: the same four-platform list as the platform switcher
 * (Phase 7, owner 1 Dec 2026). MarketplacePH and NegosyoDepot keep their own copy of a three-app strip; see the Phase 7
 * report for the matching wording to use there. The footer does not know who is signed in, so the account lines fit
 * members and visitors alike. `here` stays for the older callers; flameph.org is always "You are here".
 */
export function EcosystemFooter({ here = "flameph" }: { here?: AppKey }) {
  return (
    <section aria-labelledby="eco-h" data-here={here} className="border-b border-line bg-white">
      <div className="container-x py-6">
        <h2 id="eco-h" className="font-display text-base font-extrabold text-primary">One FLAME PH ecosystem</h2>
        <PlatformList columns />
      </div>
    </section>
  );
}
