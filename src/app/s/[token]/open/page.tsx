import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CountOpen } from "@/components/share/CountOpen";
import { destinationFor, SITE_NAMES } from "@/lib/share-earn";
import { liveOffers, sharedOffer, type Offer } from "@/lib/share-earn-server";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const o = await sharedOffer(token);
  if (!o) return { robots: { index: false } };
  const title = `${o.title} · ${o.business}`;
  // The picture comes from opengraph-image.tsx beside this page.
  return { title, description: o.blurb, robots: { index: false }, openGraph: { title, description: `${o.blurb} · ${SITE_NAMES[o.site]}`, url: `/s/${token}`, siteName: "FLAME PH" }, twitter: { card: "summary_large_image", title, description: o.blurb } };
}

/**
 * Signed-out visitors of a Share and earn link. Honest and short: what the offer is and where, that the person who shared
 * it may earn FLAME PH points if the visitor signs in first, and a way to open the offer right away without signing in.
 * A visitor who joins from here is credited to the sharer as an invite (the same as their invite link).
 * An offer that is over says so and shows up to three similar live offers instead.
 * One column on every phone; the two buttons sit at the bottom of the card, 48px tall.
 */
export default async function ShareOpen({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const o = await sharedOffer(token);
  if (!o) notFound();
  const go = destinationFor(o.dest_url, o.site, token);
  const join = `/join?${o.invite ? `ref=${encodeURIComponent(o.invite)}&` : ""}next=${encodeURIComponent(o.ended ? "/home" : `/s/${token}`)}`;
  const similar = o.ended ? similarOffers(await liveOffers(), o.site, o.business) : [];
  return (
    <main className="container-x flex min-h-[70vh] items-center justify-center py-8">
      <CountOpen kind="offer" code={token} />
      <section className="card w-full max-w-md p-5 sm:p-6" aria-labelledby="offer-h" data-share-open={o.ended ? "ended" : "live"}>
        <p className="text-xs font-bold uppercase tracking-wide text-flame-strong">{SITE_NAMES[o.site]} · Ibinahagi ng isang FLAME PH member</p>
        {o.ended && <p className="mt-2 inline-block rounded-full bg-warn-soft px-3 py-1 text-sm font-bold text-warn">Tapos na ang alok na ito</p>}
        <h1 id="offer-h" className="mt-1 text-2xl font-extrabold text-primary [overflow-wrap:anywhere]">{o.title}</h1>
        <p className="font-semibold [overflow-wrap:anywhere]">{o.business}</p>
        {o.ended ? (
          <>
            <p className="mt-2 text-muted">Hindi na aktibo ang alok na ibinahagi sa iyo. Puwede mo pa ring bisitahin ang page ng {o.business}.</p>
            <a href={go} rel="noopener noreferrer" className="btn btn-primary mt-4 min-h-12 w-full">Bisitahin ang page</a>
            {similar.length > 0 && (
              <div className="mt-5" data-share-similar>
                <h2 className="font-extrabold">Mga alok na bukas ngayon</h2>
                <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                  {similar.map((s) => (
                    <li key={s.id}><a href={s.dest_url} rel="noopener noreferrer" className="block min-h-12 p-3 hover:bg-bg-soft"><span className="block font-bold text-primary underline [overflow-wrap:anywhere]">{s.title}</span><span className="block text-sm text-muted [overflow-wrap:anywhere]">{s.business_name} · {SITE_NAMES[s.site]}</span></a></li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="mt-2 text-muted [overflow-wrap:anywhere]">{o.blurb}</p>
            <div className="mt-4 rounded-xl bg-bg-soft p-3 text-[15px]">
              <p><b>Gusto mo bang matulungan ang nag-share?</b> Kapag naka-sign in ka sa FLAME PH, makakakuha sila ng points para sa pagbisita mo. Libre ito para sa iyo, at hindi ito pera.</p>
            </div>
            <div className="mt-5 grid gap-2">
              <a href={`/login?next=${encodeURIComponent(`/s/${token}`)}`} className="btn btn-primary min-h-12 w-full">Mag-sign in at tingnan</a>
              <a href={go} rel="noopener noreferrer" className="btn btn-outline min-h-12 w-full">Tingnan na lang</a>
            </div>
          </>
        )}
        <p className="mt-3 text-center text-sm text-muted">Wala pang account? <a href={join} className="inline-flex min-h-11 items-center font-semibold text-primary underline">Sumali nang libre</a></p>
      </section>
    </main>
  );
}

/** Live offers to show when this one is over: the same business first, then the same website. */
function similarOffers(live: Offer[], site: string, business: string) {
  const near = (x: Offer) => (x.business_name === business ? 0 : x.site === site ? 1 : 2);
  return [...live].sort((a, b) => near(a) - near(b)).slice(0, 3);
}
