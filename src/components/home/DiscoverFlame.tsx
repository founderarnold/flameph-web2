import Link from "next/link";
import { IconBook, IconCalc, IconCart, IconGlobe, IconId, IconMap, IconPos, IconSpark } from "@/components/icons";
import { DISCOVER } from "@/lib/home-progress";

const ICONS = { id: IconId, globe: IconGlobe, pos: IconPos, calc: IconCalc, spark: IconSpark, book: IconBook, cart: IconCart, map: IconMap } as const;

/**
 * "Discover FLAME PH" on the signed-in Home (owner, 22 Dec 2026): the member tools and programs one tap away, like the
 * shortcut grid in Facebook's menu, with the points at which each tool's Plus extras unlock (or "Plus" once unlocked).
 */
export function DiscoverFlame({ earned }: { earned: number }) {
  return (
    <section aria-labelledby="home-discover-h" data-home="discover" className="card p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="home-discover-h" className="text-lg font-extrabold">Discover FLAME PH</h2>
        <Link href="/programs-ecosystem" prefetch={false} className="shrink-0 text-sm font-semibold text-primary underline">All programs</Link>
      </div>
      <p className="text-sm text-muted">Free tools and programs with your one FLAME PH account.</p>
      <ul className="mt-3 grid grid-cols-4 gap-x-1 gap-y-3 sm:gap-x-3">
        {DISCOVER.map((d) => {
          const Icon = ICONS[d.icon];
          const plus = "plus" in d ? d.plus : null;
          return (
            <li key={d.key}>
              <Link href={d.href} prefetch={false} data-discover={d.key}
                className="flex h-full flex-col items-center gap-1 rounded-xl px-0.5 py-1.5 text-center hover:bg-bg-soft focus-visible:outline-2 focus-visible:outline-primary">
                <span aria-hidden className="relative grid h-11 w-11 place-items-center rounded-2xl bg-primary-soft text-primary [&_svg]:h-6 [&_svg]:w-6">
                  <Icon />
                  {plus != null && earned >= plus && <span className="absolute -right-1.5 -top-1.5 rounded-full bg-ok px-1.5 text-[10px] font-extrabold leading-4 text-white">Plus</span>}
                </span>
                <span className="text-[12px] font-bold leading-tight sm:text-sm">{d.title}</span>
                <span className="hidden text-[12px] leading-tight text-muted sm:block">{d.line}</span>
                {plus != null && earned < plus && <span className="text-[11px] font-semibold leading-tight text-flame-strong">Plus at {plus} pts</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
