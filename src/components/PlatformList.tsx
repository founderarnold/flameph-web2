import Image from "next/image";
import Link from "next/link";
import { goHref } from "@/lib/ecosystem";
import { PLATFORMS, PLATFORMS_INTRO, platformAccountNote } from "@/lib/mobile-menu";

/**
 * The FLAME PH platform switcher list (Phase 7, owner 1 Dec 2026): the four platforms with their own app icons, names,
 * the owner's one-line descriptions, and what to expect about the account there. Used by the phone menu
 * (Ecosystem Platforms), the switcher button in the computer header, and the site footer.
 *
 * MarketplacePH and NegosyoDepot open through /go/<site> (allow-listed addresses only). /go knows whether the visitor is
 * signed in and, for members, uses that site's own existing sign-in start page so they arrive signed in. No sign-in
 * token is ever put in these links. ManagersPizza.com opens in a new tab as a plain link.
 *
 * `signedIn`: undefined where the page does not know (the footer); the account lines then fit both.
 * `from`: this page, for "Stay on FLAME PH" on the /go screen. `onPick`: lets a menu close itself first.
 */
export function PlatformList({ signedIn, from, onPick, intro = true, columns = false }: {
  signedIn?: boolean; from?: string; onPick?: (href: string) => (e: React.MouseEvent<HTMLAnchorElement>) => void; intro?: boolean; columns?: boolean;
}) {
  return (
    <div data-platforms>
      {intro && <p className="px-1 text-xs text-muted" data-platforms-intro>{PLATFORMS_INTRO}</p>}
      <ul role="list" aria-label="FLAME PH ecosystem platforms" className={`mt-2 grid gap-2 ${columns ? "sm:grid-cols-2 lg:grid-cols-4" : ""}`}>
        {PLATFORMS.map((p) => {
          const body = (
            <>
              <Image src={p.logo} alt={`${p.name} logo`} width={40} height={40} className="h-10 w-10 shrink-0 rounded-lg object-contain" />
              <span className="min-w-0 flex-1">
                <span className="block font-bold leading-tight">
                  {p.name}{p.here && <span className="ml-2 text-xs font-bold uppercase text-flame-strong">You are here</span>}
                </span>
                <span className="block text-xs text-muted">{p.text}</span>
                <span className="mt-0.5 block text-xs font-semibold text-fg" data-platform-account={p.account}>{platformAccountNote(p.account, signedIn)}</span>
              </span>
              {p.newTab && <><span aria-hidden className="text-muted">↗</span><span className="sr-only">(opens a new tab)</span></>}
            </>
          );
          const cls = "flex min-h-12 items-start gap-3 rounded-xl border border-line p-2 text-left hover:border-primary focus-visible:border-primary";
          if (p.here) return <li key={p.key} data-platform={p.key}><div aria-current="page" className={`${cls} border-2 border-primary`}>{body}</div></li>;
          if (p.newTab) return <li key={p.key} data-platform={p.key}><a href={p.href} target="_blank" rel="noopener" className={cls}>{body}</a></li>;
          const href = goHref(p.key as "marketplaceph" | "negosyodepot", "/", undefined, from);
          return <li key={p.key} data-platform={p.key}><Link href={href} prefetch={false} onClick={onPick?.(href)} className={cls}>{body}</Link></li>;
        })}
      </ul>
    </div>
  );
}
