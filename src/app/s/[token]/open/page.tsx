import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/server";
import { destinationFor, isToken, SITE_NAMES, type ShareSite } from "@/lib/share-earn";

export const dynamic = "force-dynamic";

type Offer = { title: string; blurb: string; dest_url: string; site: ShareSite; business: string };

async function offerFor(token: string): Promise<Offer | null> {
  if (!isToken(token)) return null;
  const admin = createAdminClient();
  if (!admin) return null;
  const { data: link } = await admin.from("share_links").select("campaign_id").eq("token", token).maybeSingle();
  if (!link) return null;
  const { data: c } = await admin.from("share_campaigns").select("title, blurb, dest_url, site, business_id").eq("id", link.campaign_id).maybeSingle();
  if (!c) return null;
  const { data: b } = await admin.from("businesses").select("name").eq("id", c.business_id).maybeSingle();
  return { title: c.title, blurb: c.blurb, dest_url: c.dest_url, site: c.site, business: b?.name ?? "A FLAME PH business" };
}

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const o = await offerFor((await params).token);
  return o ? { title: `${o.title} · ${o.business}`, description: o.blurb, robots: { index: false } } : { robots: { index: false } };
}

/**
 * Signed-out visitors of a Share and earn link. Honest and short: what the offer is and where, that the person who shared
 * it may earn FLAME PH points if the visitor signs in first, and a way to open the offer right away without signing in.
 * One column on every phone; the two buttons sit at the bottom of the card, 48px tall.
 */
export default async function ShareOpen({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const o = await offerFor(token);
  if (!o) notFound();
  const go = destinationFor(o.dest_url, o.site, token);
  return (
    <main className="container-x flex min-h-[70vh] items-center justify-center py-8">
      <section className="card w-full max-w-md p-5 sm:p-6" aria-labelledby="offer-h" data-share-open>
        <p className="text-xs font-bold uppercase tracking-wide text-flame-strong">{SITE_NAMES[o.site]} · Ibinahagi ng isang FLAME PH member</p>
        <h1 id="offer-h" className="mt-1 text-2xl font-extrabold text-primary [overflow-wrap:anywhere]">{o.title}</h1>
        <p className="font-semibold [overflow-wrap:anywhere]">{o.business}</p>
        <p className="mt-2 text-muted [overflow-wrap:anywhere]">{o.blurb}</p>
        <div className="mt-4 rounded-xl bg-bg-soft p-3 text-[15px]">
          <p><b>Gusto mo bang matulungan ang nag-share?</b> Kapag naka-sign in ka sa FLAME PH, makakakuha sila ng points para sa pagbisita mo. Libre ito para sa iyo, at hindi ito pera.</p>
        </div>
        <div className="mt-5 grid gap-2">
          <a href={`/login?next=${encodeURIComponent(`/s/${token}`)}`} className="btn btn-primary min-h-12 w-full">Mag-sign in at tingnan</a>
          <a href={go} rel="noopener noreferrer" className="btn btn-outline min-h-12 w-full">Tingnan na lang</a>
        </div>
        <p className="mt-3 text-center text-sm text-muted">Wala pang account? <a href={`/join?next=${encodeURIComponent(`/s/${token}`)}`} className="font-semibold text-primary underline">Sumali nang libre</a></p>
      </section>
    </main>
  );
}
