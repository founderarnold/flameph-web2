import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { campaignTitles, liveOffers, loadShareConf, myShareEvents, sharedToday } from "@/lib/share-earn-server";
import { EVENT_LABEL, pendingLine, pts, shortDate, SITE_NAMES, STATUS_LABEL } from "@/lib/share-earn";
import { ShareEarnButton } from "@/components/points/ShareEarnButton";

export const metadata = { title: "Ibahagi at kumita" };

/**
 * Share and earn for members (0063), inside Rewards (no new tab). Points only, never pesos. One balance: what is shown
 * as "Nakareserba" (reserved) is beside the balance, not in it. Phones: one column from 320px; two columns from 600px
 * (an unfolded fold or a tablet); three from 1280px. Every button is at least 44px tall.
 */
export default async function ShareAndEarn() {
  const { supabase, user } = await requireUser("/account/rewards/share");
  const conf = await loadShareConf();
  const [offers, mine, today, { data: pt }, { data: prof }] = await Promise.all([
    conf.on ? liveOffers() : Promise.resolve([]),
    myShareEvents(supabase, user.id),
    conf.on ? sharedToday(supabase, user.id) : Promise.resolve(0),
    supabase.rpc("member_points"),
    supabase.from("profiles").select("tier").eq("id", user.id).maybeSingle(),
  ]);
  const balance = Number((Array.isArray(pt) ? pt[0] : pt)?.balance ?? 0);
  const titles = await campaignTitles(supabase, mine.rows.map((r) => r.campaign_id ?? ""));
  const paying = !!prof?.tier && prof.tier !== "free";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link href="/account/rewards" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">← Rewards</Link>
        <h1 className="text-3xl font-extrabold text-primary">Ibahagi at kumita</h1>
        <p className="mt-1 text-muted">I-share ang alok ng kapwa negosyante. Kumita ng FLAME PH points kapag may verified na bumisita o bumili.</p>
        <Link href="/account/links" className="inline-flex min-h-11 items-center font-semibold text-primary underline">Tingnan ang mga link ko at resulta</Link>
      </div>

      <section className="grid grid-cols-2 gap-3" aria-label="Points mo">
        <div className="card min-w-0 p-4">
          <p className="text-xs font-bold uppercase text-muted">Points mo</p>
          <p className="font-display text-2xl font-extrabold tabular-nums text-primary [overflow-wrap:anywhere] sm:text-3xl">{pts(balance)}</p>
          <p className="text-xs text-muted">Isang balance sa buong FLAME PH</p>
        </div>
        <div className="card min-w-0 p-4" data-share-reserved>
          <p className="text-xs font-bold uppercase text-muted">Nakareserba</p>
          <p className="font-display text-2xl font-extrabold tabular-nums text-flame-strong [overflow-wrap:anywhere] sm:text-3xl">{pts(mine.pending)}</p>
          <p className="text-xs text-muted">{mine.pending > 0 && mine.nextReady ? `Magagamit simula ${shortDate(mine.nextReady)}` : "Wala pang hinihintay"}</p>
        </div>
      </section>

      {!conf.on ? (
        <section className="card p-5" data-share-soon>
          <p className="text-sm font-bold uppercase text-flame-strong">Coming soon</p>
          <h2 className="mt-1 text-xl font-extrabold">Malapit nang magbukas</h2>
          <p className="mt-1 text-muted">Ang mga negosyanteng may paid membership ay maglalaan ng buwanang allowance para sa alok nila. Kapag nag-share ka at may verified na bumisita o bumili, makakakuha ka ng points sa iisang FLAME PH balance mo. Wala pang alok na puwedeng i-share ngayon.</p>
        </section>
      ) : (
        <>
          <p className="text-[15px]" data-share-today>Na-share ngayong araw: <b className="tabular-nums">{today} sa {conf.daily_campaigns}</b> alok. <span className="text-muted">Bukas ulit ang bilang pagdating ng hatinggabi.</span></p>
          {offers.length === 0 ? (
            <div className="card space-y-3 p-5" data-share-empty>
              <p className="text-muted">Bukas na ang Ibahagi at kumita, pero wala pang alok ngayon. Habang naghihintay, puwede mong imbitahan ang mga kaibigan mo sa FLAME PH.</p>
              <Link href="/account/rewards" className="btn btn-primary min-h-12 w-full sm:w-auto">Mag-imbita ng kaibigan</Link>
            </div>
          ) : (
            <ul className="grid gap-3 min-[600px]:grid-cols-2 xl:grid-cols-3" data-share-offers>
              {offers.map((o) => (
                <li key={o.id} className="card flex min-w-0 flex-col p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted">{SITE_NAMES[o.site]}</p>
                  <h2 className="text-lg font-extrabold leading-snug [overflow-wrap:anywhere]"><Link href={`/account/rewards/share/${o.id}`} className="hover:underline">{o.title}</Link></h2>
                  <p className="text-sm font-semibold [overflow-wrap:anywhere]">{o.business_name}</p>
                  <p className="mt-1 line-clamp-3 text-sm text-muted">{o.blurb}</p>
                  <ul className="mt-3 flex flex-wrap gap-2 text-sm font-bold">
                    {o.visit_points > 0 && <li className="rounded-full bg-primary-soft px-3 py-1 text-primary">+{o.visit_points} pts bawat bisita</li>}
                    {o.sale_points > 0 && <li className="rounded-full bg-flame-soft px-3 py-1 text-flame-strong">+{o.sale_points} pts kapag nabili</li>}
                  </ul>
                  <p className="mt-2 text-xs text-muted tabular-nums">{o.pool_left > 0 ? `${pts(o.pool_left)} pts pa ang natitira` : "Ubos na ang points ngayong buwan"}</p>
                  <div className="mt-auto pt-3">
                    {o.pool_left > 0
                      ? <ShareEarnButton offer={{ id: o.id, title: o.title, business: o.business_name, blurb: o.blurb, site: o.site }} />
                      : <Link href={`/account/rewards/share/${o.id}`} className="btn btn-outline min-h-12 w-full">Tingnan</Link>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <details className="card p-4" data-share-rules>
        <summary className="min-h-11 cursor-pointer content-center text-lg font-extrabold">Paano ito gumagana</summary>
        <ul className="mt-2 space-y-2 text-[15px]">
          <li>✅ <b>Verified na bisita:</b> isang taong naka-sign in sa FLAME PH na nagbukas ng link mo. Isang beses lang bawat tao bawat alok bawat linggo (Lunes hanggang Linggo).</li>
          <li>✅ <b>Nabili:</b> sa MarketplacePH lang. Nakareserba ang points hanggang ma-deliver ang order at lumipas ang {conf.sale_hold_days} araw nang walang refund o reklamo.</li>
          <li>⛔ Walang points para sa sarili mong negosyo, sa sarili mong bisita, o sa parehong phone o computer.</li>
          <li>📅 Hanggang {conf.daily_campaigns} na magkakaibang alok bawat araw sa apat na website. Ang parehong link ulit ay hindi na binibilang.</li>
          <li>🎁 Ang points ay hindi pera at hindi mailalabas bilang cash. Pumapasok ito sa iisang FLAME PH points balance mo.</li>
          <li>🙏 Ipadala lang sa kakilala o grupong pumapayag. Bawal ang spam at mass sending.</li>
        </ul>
      </details>

      <section id="history" className="scroll-mt-24" aria-labelledby="hist-h">
        <h2 id="hist-h" className="text-xl font-extrabold">Kasaysayan ng points mo rito</h2>
        {mine.rows.length === 0 ? <p className="mt-2 text-muted">Wala pa. Mag-share ng alok para magsimula.</p> : (
          <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-card" data-share-history>
            {mine.rows.map((r) => (
              <li key={r.idem_key} className="flex min-w-0 items-start justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="font-semibold [overflow-wrap:anywhere]">{EVENT_LABEL[r.event_type] ?? "Share and earn"}{r.campaign_id && titles.get(r.campaign_id) ? ` · ${titles.get(r.campaign_id)}` : ""}</p>
                  <p className="text-sm text-muted">
                    {r.status === "pending" ? pendingLine(r)
                      : r.status === "counted" ? `${STATUS_LABEL.counted} · ${shortDate(r.approved_at)}`
                      : `${STATUS_LABEL.voided}${r.reason ? `: ${r.reason}` : ""}`}
                  </p>
                </div>
                <span className={`shrink-0 text-right font-extrabold tabular-nums ${r.status === "counted" ? "text-ok" : r.status === "pending" ? "text-flame-strong" : "text-muted line-through"}`}>+{pts(r.points)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-sm text-muted">
        {paying
          ? <>May negosyo ka? <Link href="/account/rewards/sponsor" className="font-semibold text-primary underline">Gumawa ng Share and earn campaign</Link> gamit ang buwanang allowance ng membership mo.</>
          : <>Ang mga negosyanteng may paid membership (Starter pataas) ay puwedeng gumawa ng sariling campaign. <Link href="/membership" className="font-semibold text-primary underline">Tingnan ang memberships</Link>.</>}
      </p>
    </div>
  );
}
