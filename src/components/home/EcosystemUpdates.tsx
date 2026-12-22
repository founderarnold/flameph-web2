import Image from "next/image";
import Link from "next/link";
import { WhatsNew } from "./WhatsNew";
import { ECOSYSTEM_UPDATES, FLAGSHIP_PROGRAMS, HOW_TO_TIPS, type HomeCard } from "@/lib/home-ecosystem";

function CardLink({ c, className, children }: { c: HomeCard; className: string; children: React.ReactNode }) {
  return c.external
    ? <a href={c.href} target="_blank" rel="noopener" className={className}>{children}</a>
    : <Link href={c.href} prefetch={false} className={className}>{children}</Link>;
}

/** One picture card in a sideways row. */
function Card({ c, wide = false }: { c: HomeCard; wide?: boolean }) {
  return (
    <CardLink c={c} className={`card flex h-full flex-col overflow-hidden hover:border-primary ${wide ? "w-72 sm:w-80" : "w-60"}`}>
      <span className={`relative block shrink-0 ${wide ? "h-36" : "h-32"} ${c.contain ? "bg-white" : "bg-bg-soft"}`}>
        <Image src={c.image} alt="" fill sizes={wide ? "320px" : "240px"} className={c.contain ? "object-contain p-3" : "object-cover"} />
        {c.tag && <span className="absolute left-2 top-2 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-bold text-white shadow">{c.tag}</span>}
      </span>
      <span className="flex flex-1 flex-col p-3">
        <span className="block font-bold leading-snug">{c.title}</span>
        <span className="mt-1 line-clamp-3 block text-sm leading-5 text-muted">{c.text}</span>
        <span className="mt-auto pt-2 text-sm font-bold text-primary">{c.cta} {c.external ? "↗" : "→"}</span>
      </span>
    </CardLink>
  );
}

function Row({ id, title, sub, cards, wide, more }: { id: string; title: string; sub: string; cards: HomeCard[]; wide?: boolean; more?: { href: string; label: string } }) {
  return (
    <div data-home-row={id}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 id={`home-${id}-h`} className="text-base font-extrabold">{title}</h3>
        {more && <Link href={more.href} prefetch={false} className="shrink-0 text-sm font-semibold text-primary underline">{more.label}</Link>}
      </div>
      <p className="text-sm text-muted">{sub}</p>
      <ul aria-labelledby={`home-${id}-h`} className="-mx-4 mt-2 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:scroll-px-0 sm:px-0">
        {cards.map((c) => <li key={c.key} className="shrink-0 snap-start"><Card c={c} wide={wide} /></li>)}
      </ul>
    </div>
  );
}

/**
 * Signed-in Home (owner, 16 Dec 2026), before Members to connect with: what's new across the FLAME PH web apps (22 Dec
 * 2026), updates about the FLAME PH ecosystem sites, tips on using flameph.org, and the flagship programs. Pictures
 * from the site's own images.
 */
export function EcosystemUpdates() {
  return (
    <section aria-labelledby="home-eco-h" data-home="ecosystem" className="space-y-5">
      <div>
        <h2 id="home-eco-h" className="text-lg font-bold">FLAME PH Ecosystem Updates</h2>
        <p className="text-sm text-muted">Your one FLAME PH account works on flameph.org, MarketplacePH and NegosyoDepot.</p>
      </div>
      <WhatsNew />
      <Row id="eco-apps" title="Our ecosystem web apps" sub="How each website can help your business" cards={ECOSYSTEM_UPDATES} wide />
      <Row id="eco-tips" title="How to use FLAME PH" sub="Quick tips to get more from flameph.org" cards={HOW_TO_TIPS} />
      <Row id="eco-flagships" title="Flagship programs" sub="FLAME PH programs for MSMEs and communities" cards={FLAGSHIP_PROGRAMS} wide more={{ href: "/programs-ecosystem", label: "See all" }} />
    </section>
  );
}
