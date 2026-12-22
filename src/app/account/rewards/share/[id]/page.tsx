import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { liveOffers, loadShareConf } from "@/lib/share-earn-server";
import { pts, SITE_NAMES } from "@/lib/share-earn";
import { ShareEarnButton } from "@/components/points/ShareEarnButton";

export const metadata = { title: "Ibahagi at kumita" };

/** One Share and earn offer: what it is, the points, the rules, and a share button fixed within thumb reach on phones. */
export default async function ShareOffer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/account/rewards/share/${id}`);
  const conf = await loadShareConf();
  const o = conf.on ? (await liveOffers()).find((x) => x.id === id) : null;
  if (!o) notFound();
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/account/rewards/share" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">← Ibahagi at kumita</Link>
      <article className="card p-5">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">{SITE_NAMES[o.site]}</p>
        <h1 className="text-2xl font-extrabold text-primary [overflow-wrap:anywhere] sm:text-3xl">{o.title}</h1>
        <p className="font-semibold [overflow-wrap:anywhere]">{o.business_name}</p>
        <p className="mt-2 text-[15px] [overflow-wrap:anywhere]">{o.blurb}</p>
        <a href={o.dest_url} target="_blank" rel="noopener" className="mt-2 inline-flex min-h-11 items-center font-semibold text-primary underline">Tingnan ang alok sa {SITE_NAMES[o.site]}</a>
        <dl className="mt-4 grid grid-cols-2 gap-3">
          {o.visit_points > 0 && <div className="min-w-0 rounded-xl bg-primary-soft p-3"><dt className="text-xs font-bold uppercase text-muted">Bawat verified na bisita</dt><dd className="text-2xl font-extrabold tabular-nums text-primary">+{o.visit_points} pts</dd></div>}
          {o.sale_points > 0 && <div className="min-w-0 rounded-xl bg-flame-soft p-3"><dt className="text-xs font-bold uppercase text-muted">Kapag nabili</dt><dd className="text-2xl font-extrabold tabular-nums text-flame-strong">+{o.sale_points} pts</dd><dd className="text-xs text-muted">Kasama na ang points ng bisita</dd></div>}
          <div className="col-span-2 min-w-0 rounded-xl border border-line p-3"><dt className="text-xs font-bold uppercase text-muted">Natitira ngayong buwan</dt><dd className="text-lg font-extrabold tabular-nums [overflow-wrap:anywhere]">{pts(o.pool_left)} pts</dd></div>
        </dl>
      </article>
      <section className="card p-5" aria-labelledby="rules-h">
        <h2 id="rules-h" className="text-lg font-extrabold">Bago ka mag-share</h2>
        <ul className="mt-2 space-y-1 text-[15px]">
          <li>• Isang beses lang bawat tao bawat linggo ang bilang ng bisita, at dapat naka-sign in sila sa FLAME PH.</li>
          {o.sale_points > 0 && <li>• Ang points sa nabili ay nakareserba hanggang ma-deliver ang order at lumipas ang {conf.sale_hold_days} araw nang walang refund o reklamo.</li>}
          <li>• Walang points para sa sarili mong negosyo, sa sarili mong bisita, o sa parehong phone o computer.</li>
          <li>• Hanggang {conf.daily_campaigns} na magkakaibang alok bawat araw. Bawal ang spam at mass sending.</li>
          <li>• Ang points ay hindi pera. Pumapasok ito sa iisang FLAME PH points balance mo.</li>
        </ul>
      </section>
      {o.pool_left > 0
        ? <ShareEarnButton sticky offer={{ id: o.id, title: o.title, business: o.business_name, blurb: o.blurb, site: o.site }} label="Ibahagi ang alok na ito" />
        : <p className="card p-4 font-semibold">Ubos na ang points ng alok na ito ngayong buwan.</p>}
    </div>
  );
}
