import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ECO_APPS, ecoTarget, cleanWhy, safeFrom } from "@/lib/ecosystem";
import { PLATFORMS, platformAccountNote } from "@/lib/mobile-menu";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Opening a FLAME PH app", robots: { index: false, follow: false } };

const LOGO: Record<string, string> = { marketplaceph: "/ecosystem/marketplaceph-logo.png", negosyodepot: "/ecosystem/negosyodepot-logo.png" };
const ABOUT: Record<string, string> = {
  marketplaceph: "MarketplacePH is the FLAME PH ecosystem's site for online selling, customers, jobs and hiring.",
  negosyodepot: "NegosyoDepot is the FLAME PH ecosystem's site for B2B products, suppliers and business packages.",
};
const FIL: Record<string, string> = {
  marketplaceph: "Gamit ang iyong FLAME PH account. Sa unang beses, gagawa rin ito ng sariling MarketplacePH account na naka-link dito.",
  negosyodepot: "Gamit ang iyong FLAME PH account. Walang hiwalay na account sa NegosyoDepot.",
};

/**
 * The step between flameph.org and MarketplacePH or NegosyoDepot: says where the member is going and why, and what
 * happens to their account there, then opens it. Only addresses listed in src/lib/ecosystem.ts open; anything else is
 * "not found". Signed-in members go through that site's own existing sign-in start page (one-time ticket bound to the
 * browser, no sign-in token in any address), so they arrive signed in. "Stay on FLAME PH" goes back to `from`.
 */
export default async function Go({ params, searchParams }: { params: Promise<{ app: string }>; searchParams: Promise<{ to?: string; why?: string; from?: string }> }) {
  const { app } = await params;
  const sp = await searchParams;
  if (!ecoTarget(app, sp.to)) notFound();
  const supabase = await createClient();
  const signedIn = !!(supabase && (await supabase.auth.getUser()).data.user);
  const target = ecoTarget(app, sp.to, signedIn)!;
  const a = ECO_APPS[app as "marketplaceph" | "negosyodepot"];
  const account = PLATFORMS.find((p) => p.key === app)?.account ?? "sso";
  const why = cleanWhy(sp.why);
  const back = safeFrom(sp.from);
  return (
    <section className="container-x py-12">
      <meta httpEquiv="refresh" content={`4;url=${target}`} />
      <div className="mx-auto max-w-md card space-y-4 p-6 text-center">
        <p className="text-sm font-bold uppercase tracking-wide text-flame-strong">One FLAME PH ecosystem</p>
        <span className="relative mx-auto block h-16 w-48"><Image src={LOGO[app]} alt={`${a.name} logo`} fill sizes="192px" className="object-contain" /></span>
        <h1 className="text-2xl font-extrabold text-primary">Opening {a.name}</h1>
        <p className="text-muted">{ABOUT[app]}</p>
        {why && <p className="text-sm">You chose: <strong>{why}</strong></p>}
        <p className="rounded-xl bg-bg-soft p-3 text-sm" data-go-account={signedIn ? "member" : "visitor"}>
          {platformAccountNote(account, signedIn)} {FIL[app]}
        </p>
        <a href={target} className="btn btn-primary min-h-11 w-full">Continue to {a.name}</a>
        <p className="text-xs text-muted" aria-live="polite">Opening by itself in a few seconds.</p>
        <Link href={back} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">
          {back === "/" ? "Stay on FLAME PH" : "Go back to FLAME PH"}
        </Link>
      </div>
    </section>
  );
}
