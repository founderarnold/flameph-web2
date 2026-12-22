import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { Notice } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { createShareCampaign, setShareCampaign } from "@/app/account/share-actions";
import { loadShareConf } from "@/lib/share-earn-server";
import { CAMPAIGN_PROBLEMS, pts, SALE_POINTS_MAX, shortDate, SITE_NAMES, SHARE_SITES, VISIT_POINTS_MAX, ALLOCATION_MIN } from "@/lib/share-earn";

export const metadata = { title: "Share and earn campaigns" };

type Campaign = { id: string; title: string; site: keyof typeof SITE_NAMES; status: string; allocation: number; visit_points: number; sale_points: number; period: string; review_note: string | null; created_at: string };
type Totals = { allocation: number; pending: number; issued: number; voided: number; left_in_pool: number; visits: number; sales: number; sharers: number };
const STATUS: Record<string, [string, string]> = {
  submitted: ["Waiting for FLAME PH review", "bg-warn-soft"], active: ["Live", "bg-ok-soft"], paused: ["Paused", "bg-bg-soft"],
  ended: ["Ended", "bg-bg-soft"], rejected: ["Not approved", "bg-danger-soft"],
};
const DONE: Record<string, string> = { submitted: "Sent for review. FLAME PH will check it, usually within 1 working day.", paused: "Paused. No new points are promised while it is paused.", active: "Live again.", ended: "Ended. What wasn't used goes back to this month's allowance." };

/**
 * Sponsors (paying tiers). Leads with one number (what you can still give this month) and one line; each campaign leads
 * with points given and keeps the full reconciliation behind "See the breakdown". The allowance is campaign capacity
 * FLAME PH grants every month, never the sponsor's own points and never money. Points only, no pesos.
 * Phones and tablets: one column. From 1024px: campaigns and the new-campaign form side by side.
 */
export default async function Sponsor({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  const sp = await searchParams;
  const { user } = await requireUser("/account/rewards/sponsor");
  const admin = createAdminClient();
  const conf = await loadShareConf(admin);
  const [{ data: al }, { data: camps }, { data: biz }] = admin ? await Promise.all([
    admin.rpc("share_allowance", { p_user: user.id }),
    admin.from("share_campaigns").select("id, title, site, status, allocation, visit_points, sale_points, period, review_note, created_at").eq("sponsor_id", user.id).order("created_at", { ascending: false }).limit(50),
    admin.from("businesses").select("id, name").eq("owner_id", user.id).eq("published", true).order("name"),
  ]) : [{ data: null }, { data: null }, { data: null }];
  const a = (Array.isArray(al) ? al[0] : al) as { tier: string; monthly: number; allocated: number; left_this_month: number; period: string } | null;
  const list = (camps ?? []) as Campaign[];
  const totals = new Map<string, Totals>();
  if (admin) await Promise.all(list.map(async (c) => {
    const { data } = await admin.rpc("share_campaign_totals", { p_campaign: c.id });
    const t = (Array.isArray(data) ? data[0] : data) as Totals | null;
    if (t) totals.set(c.id, t);
  }));
  const businesses = (biz ?? []) as { id: string; name: string }[];
  const left = a?.left_this_month ?? 0;
  const monthEnd = (() => { const [y, m] = (a?.period ?? "2026-12").split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString(); })();
  const err = sp.error ? CAMPAIGN_PROBLEMS[sp.error as keyof typeof CAMPAIGN_PROBLEMS] ?? CAMPAIGN_PROBLEMS.failed : null;

  if (!a) return <Notice tone="info">Share and earn campaigns open after FLAME PH finishes a database update.</Notice>;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/account/rewards" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">← Rewards</Link>
        <h1 className="text-3xl font-extrabold text-primary">Share and earn campaigns</h1>
      </div>
      {sp.done && DONE[sp.done] && <div role="status"><Notice tone="ok">{DONE[sp.done]}</Notice></div>}
      {err && <div role="alert"><Notice tone="danger">{err}</Notice></div>}

      <section className="card p-5" aria-labelledby="left-h" data-sponsor-headline>
        <p id="left-h" className="text-sm font-bold uppercase text-muted">Points you can still give this month</p>
        <p className="font-display text-5xl font-extrabold tabular-nums text-primary [overflow-wrap:anywhere]">{pts(left)}</p>
        <p className="mt-1 text-[15px] text-muted">
          {a.monthly > 0
            ? <>Your {a.tier.replace(/^\w/, (x) => x.toUpperCase())} membership gives {pts(a.monthly)} points to award each month. They are not your own points and never cost you points. Unused points end on {shortDate(monthEnd)}.</>
            : <>Campaigns come with paid memberships (Starter and up). <Link href="/membership" className="font-semibold text-primary underline">See memberships</Link>.</>}
        </p>
      </section>

      {!conf.on && <Notice tone="info">Share and earn is not open yet. You can look around; campaigns can be sent once FLAME PH opens it.</Notice>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <section aria-labelledby="camps-h" className="min-w-0">
          <h2 id="camps-h" className="text-xl font-extrabold">Your campaigns</h2>
          {list.length === 0 ? <p className="mt-2 text-muted">None yet. Create your first one.</p> : (
            <ul className="mt-3 space-y-3">
              {list.map((c) => {
                const t = totals.get(c.id);
                const [label, tone] = STATUS[c.status] ?? [c.status, "bg-bg-soft"];
                return (
                  <li key={c.id} className="card min-w-0 p-4" data-sponsor-campaign>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${tone}`}>{label}</span>
                      <span className="text-xs text-muted">{SITE_NAMES[c.site]} · {c.period}</span>
                    </div>
                    <h3 className="mt-2 text-lg font-extrabold [overflow-wrap:anywhere]">{c.title}</h3>
                    {t && (
                      <>
                        <p className="mt-1"><span className="font-display text-3xl font-extrabold tabular-nums text-primary">{pts(t.issued)}</span> <span className="text-muted">points given to members who shared</span></p>
                        <p className="text-sm text-muted tabular-nums">{pts(t.visits)} verified visit{t.visits === 1 ? "" : "s"}{c.sale_points > 0 ? ` · ${pts(t.sales)} sale${t.sales === 1 ? "" : "s"}` : ""} · {pts(t.left_in_pool)} points left</p>
                        <details className="mt-2 rounded-xl border border-line">
                          <summary className="min-h-11 cursor-pointer content-center px-3 font-semibold">See the breakdown</summary>
                          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-3 pb-3 text-sm tabular-nums">
                            <dt>Set aside for this campaign</dt><dd className="text-right font-bold">{pts(t.allocation)}</dd>
                            <dt>Given (approved)</dt><dd className="text-right">{pts(t.issued)}</dd>
                            <dt>Reserved (waiting for the hold)</dt><dd className="text-right">{pts(t.pending)}</dd>
                            <dt>Returned (refunds, reviews)</dt><dd className="text-right">{pts(t.voided)}</dd>
                            <dt>Left to give</dt><dd className="text-right">{pts(t.left_in_pool)}</dd>
                            <dt>Members sharing it</dt><dd className="text-right">{pts(t.sharers)}</dd>
                            <dt>Points per verified visit</dt><dd className="text-right">{c.visit_points}</dd>
                            {c.sale_points > 0 && <><dt>Points per completed sale</dt><dd className="text-right">{c.sale_points}</dd></>}
                          </dl>
                          <p className="px-3 pb-3 text-xs text-muted">Given + reserved + left = set aside. Returned points went back into &quot;left&quot;. When a campaign ends, what is left goes back to this month&apos;s allowance only.</p>
                        </details>
                      </>
                    )}
                    {c.review_note && <p className="mt-2 text-sm text-muted">FLAME PH note: {c.review_note}</p>}
                    {["submitted", "active", "paused"].includes(c.status) && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {c.status === "active" && <form action={setShareCampaign}><input type="hidden" name="campaign_id" value={c.id} /><input type="hidden" name="action" value="pause" /><SubmitButton className="btn btn-outline min-h-11 px-4">Pause</SubmitButton></form>}
                        {c.status === "paused" && <form action={setShareCampaign}><input type="hidden" name="campaign_id" value={c.id} /><input type="hidden" name="action" value="resume" /><SubmitButton className="btn btn-primary min-h-11 px-4">Resume</SubmitButton></form>}
                        <details className="w-full sm:w-auto">
                          <summary className="btn btn-ghost min-h-11 cursor-pointer px-4">{c.status === "submitted" ? "Withdraw" : "End campaign"}</summary>
                          <form action={setShareCampaign} className="mt-2 rounded-xl border border-line p-3 text-sm">
                            <p>{c.status === "submitted" ? "Withdraw it from review?" : "End it for good? Reserved points are still honoured. What is left goes back to this month's allowance."}</p>
                            <input type="hidden" name="campaign_id" value={c.id} /><input type="hidden" name="action" value="end" />
                            <SubmitButton className="btn btn-danger mt-2 min-h-11 px-4" pendingText="Ending…">{c.status === "submitted" ? "Yes, withdraw" : "Yes, end it"}</SubmitButton>
                          </form>
                        </details>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {a.monthly > 0 && (
          <section id="new" className="card scroll-mt-24 p-5 lg:sticky lg:top-24" aria-labelledby="new-h">
            <h2 id="new-h" className="text-xl font-extrabold">New campaign</h2>
            {businesses.length === 0 ? (
              <p className="mt-2 text-muted">You need a business published in the <Link href="/account/business" className="font-semibold text-primary underline">FLAME PH directory</Link> first.</p>
            ) : left < ALLOCATION_MIN ? (
              <p className="mt-2 text-muted">You have used this month&apos;s allowance. It renews on the 1st.</p>
            ) : (
              <form action={createShareCampaign} className="mt-3 space-y-3">
                <div><label htmlFor="sc-biz" className="label">Your business</label>
                  <select id="sc-biz" name="business_id" required className="input min-h-12">{businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
                <fieldset><legend className="label">Where is the offer?</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {SHARE_SITES.map((s, i) => (
                      <label key={s} className="flex min-h-12 items-center gap-2 rounded-xl border border-line px-3 text-sm font-semibold has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
                        <input type="radio" name="site" value={s} defaultChecked={i === 0} required /> {SITE_NAMES[s]}
                      </label>
                    ))}
                  </div></fieldset>
                <div><label htmlFor="sc-title" className="label">Offer name</label><input id="sc-title" name="title" required minLength={4} maxLength={80} className="input min-h-12" placeholder="Pizza Negosyo Package" /></div>
                <div><label htmlFor="sc-blurb" className="label">One or two honest sentences</label><textarea id="sc-blurb" name="blurb" required minLength={10} maxLength={200} rows={3} className="input" /></div>
                <div><label htmlFor="sc-url" className="label">Link to the offer</label><input id="sc-url" name="dest_url" type="url" required maxLength={500} inputMode="url" className="input min-h-12" placeholder="https://www.marketplaceph.com/listing/…" />
                  <p className="mt-1 text-xs text-muted">On the website you chose. FLAME PH checks that it is your own offer.</p></div>
                <div className="grid grid-cols-2 items-end gap-2">
                  <div><label htmlFor="sc-visit" className="label">Points per verified visit</label><input id="sc-visit" name="visit_points" type="number" inputMode="numeric" min={0} max={VISIT_POINTS_MAX} defaultValue={2} required className="input min-h-12" /></div>
                  <div><label htmlFor="sc-sale" className="label">Points per sale</label><input id="sc-sale" name="sale_points" type="number" inputMode="numeric" min={0} max={SALE_POINTS_MAX} defaultValue={0} className="input min-h-12" /></div>
                </div>
                <p className="-mt-1 text-xs text-muted">Sales count on MarketplacePH only. A sale gives its points in all (the visit is included).</p>
                <div><label htmlFor="sc-alloc" className="label">Set aside this month (up to {pts(left)})</label><input id="sc-alloc" name="allocation" type="number" inputMode="numeric" min={ALLOCATION_MIN} max={left} step={10} defaultValue={Math.min(left, 1000)} required className="input min-h-12" /></div>
                <p className="rounded-xl bg-bg-soft p-3 text-sm">This uses your monthly allowance, not your own points, and costs nothing extra. What isn&apos;t used comes back if you end the campaign this month; nothing carries over to next month. FLAME PH reviews every campaign before it goes live.</p>
                <SubmitButton className="btn btn-primary min-h-12 w-full" pendingText="Sending…">Send for review</SubmitButton>
              </form>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
