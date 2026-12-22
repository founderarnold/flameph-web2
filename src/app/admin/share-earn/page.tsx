import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { Notice } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { loadShareConf } from "@/lib/share-earn-server";
import { PAYING_TIERS, pts, SITE_NAMES } from "@/lib/share-earn";
import { reviewShareCampaign, saveShareSettings, voidShareEvent } from "./actions";

export const metadata = { title: "Share and earn" };

type Row = { id: string; title: string; blurb: string; site: keyof typeof SITE_NAMES; dest_url: string; status: string; allocation: number; visit_points: number; sale_points: number; period: string; created_at: string; sponsor_id: string; business_id: string };
const DONE: Record<string, string> = { settings: "Saved.", approved: "Approved. The campaign is live and the sponsor was told.", declined: "Declined. The sponsor was told why.", voided: "Reward reversed. It stays in history.", void_none: "Nothing to reverse for that key." };
const ERR: Record<string, string> = { db: "The database isn't connected.", checks: "Tick all three checks before approving.", note: "Write a short reason for the sponsor.", eligible: "Can't approve: the business is no longer public, isn't the sponsor's, or the month has passed.", missing: "That campaign was already decided.", void: "Paste a reward key (sv:… or ss:…) and a short reason." };

/** Admins: Share and earn switch and allowances, campaigns to review, live campaigns with totals, and reversing a reward. */
export default async function AdminShareEarn({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  const sp = await searchParams;
  await requireStaff(["super_admin", "admin"]);
  const admin = createAdminClient();
  const conf = await loadShareConf(admin);
  const { data, error } = admin ? await admin.from("share_campaigns").select("id, title, blurb, site, dest_url, status, allocation, visit_points, sale_points, period, created_at, sponsor_id, business_id").in("status", ["submitted", "active", "paused"]).order("created_at").limit(200) : { data: null, error: true };
  const rows = (data ?? []) as Row[];
  const ids = [...new Set(rows.flatMap((r) => [r.sponsor_id]))];
  const [{ data: people }, { data: biz }] = admin && rows.length ? await Promise.all([
    admin.from("profiles").select("id, full_name, tier").in("id", ids),
    admin.from("businesses").select("id, name, slug, owner_id").in("id", [...new Set(rows.map((r) => r.business_id))]),
  ]) : [{ data: [] }, { data: [] }];
  const who = new Map(((people ?? []) as { id: string; full_name: string | null; tier: string | null }[]).map((p) => [p.id, p]));
  const bz = new Map(((biz ?? []) as { id: string; name: string; slug: string; owner_id: string }[]).map((b) => [b.id, b]));
  const waiting = rows.filter((r) => r.status === "submitted");
  const live = rows.filter((r) => r.status !== "submitted");

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold text-primary">Share and earn</h1>
      <p className="text-sm text-muted">Members share live campaigns and earn points in the one FLAME PH balance: verified visits (signed-in members, once a week per person) and completed MarketplacePH sales (held {conf.sale_hold_days} days). Sponsors use a monthly allowance from their paid tier, never their own points. Points only: no money values are shown anywhere until the owner approves a redemption basis.</p>
      {sp.done && DONE[sp.done] && <div role="status"><Notice tone="ok">{DONE[sp.done]}</Notice></div>}
      {sp.error && <div role="alert"><Notice tone="danger">{ERR[sp.error] ?? "That didn't go through."}</Notice></div>}
      {error && <Notice tone="info">Share and earn needs database update 0063 first.</Notice>}

      <section className="card p-5" aria-labelledby="set-h">
        <h2 id="set-h" className="text-xl font-extrabold">Settings</h2>
        <form action={saveShareSettings} className="mt-3 space-y-4">
          <label className="flex min-h-12 items-center gap-3 font-semibold"><input type="checkbox" name="on" defaultChecked={conf.on} className="h-5 w-5" /> Share and earn is ON (members can share and earn, sponsors can send campaigns)</label>
          <fieldset><legend className="label">Monthly award allowance per paying tier (points of campaign capacity, not money)</legend>
            <div className="grid grid-cols-2 gap-2 min-[600px]:grid-cols-3 lg:grid-cols-5">
              {PAYING_TIERS.map((t) => (
                <div key={t}><label htmlFor={`al-${t}`} className="text-sm font-semibold capitalize">{t}</label>
                  <input id={`al-${t}`} name={`allowance_${t}`} type="number" inputMode="numeric" min={0} max={1000000} step={10} defaultValue={conf.allowance[t]} className="input min-h-12" /></div>
              ))}
            </div></fieldset>
          <div className="grid grid-cols-1 gap-2 min-[600px]:grid-cols-3">
            <div><label htmlFor="dc" className="label">Different campaigns a member may share a day</label><input id="dc" name="daily_campaigns" type="number" min={1} max={50} defaultValue={conf.daily_campaigns} className="input min-h-12" /></div>
            <div><label htmlFor="vh" className="label">Days before visit points are approved</label><input id="vh" name="visit_hold_days" type="number" min={0} max={30} defaultValue={conf.visit_hold_days} className="input min-h-12" /></div>
            <div><label htmlFor="sh" className="label">Days after a completed order before sale points are approved</label><input id="sh" name="sale_hold_days" type="number" min={0} max={60} defaultValue={conf.sale_hold_days} className="input min-h-12" /></div>
          </div>
          <SubmitButton className="btn btn-primary min-h-12">Save settings</SubmitButton>
        </form>
      </section>

      <section aria-labelledby="wait-h">
        <h2 id="wait-h" className="text-xl font-extrabold">Waiting for review ({waiting.length})</h2>
        {waiting.length === 0 ? <p className="mt-2 text-muted">Nothing waiting.</p> : (
          <ul className="mt-3 space-y-3">
            {waiting.map((r) => {
              const b = bz.get(r.business_id), p = who.get(r.sponsor_id);
              return (
                <li key={r.id} className="card space-y-2 p-4">
                  <p className="text-xs text-muted">{SITE_NAMES[r.site]} · {r.period} · sponsor {p?.full_name ?? "member"} ({p?.tier ?? "free"})</p>
                  <h3 className="text-lg font-extrabold [overflow-wrap:anywhere]">{r.title}</h3>
                  <p className="text-sm [overflow-wrap:anywhere]">{r.blurb}</p>
                  <p className="text-sm">Business: <a className="font-semibold text-primary underline" href={`/directory/${b?.slug ?? ""}`} target="_blank" rel="noopener">{b?.name ?? "?"}</a> · Link: <a className="break-all text-primary underline" href={r.dest_url} target="_blank" rel="noopener noreferrer">{r.dest_url}</a></p>
                  <p className="text-sm tabular-nums">Set aside {pts(r.allocation)} · {r.visit_points} per visit{r.sale_points ? ` · ${r.sale_points} per sale` : ""}</p>
                  <form action={reviewShareCampaign} className="space-y-2 rounded-xl border border-line p-3">
                    <input type="hidden" name="campaign_id" value={r.id} />
                    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="own_offer" /> The link is this sponsor&apos;s own offer (their store, listing or page)</label>
                    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="honest" /> The name and sentences are true, with no income or cash claims</label>
                    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="link" /> The link opens and the offer can really be bought or booked</label>
                    <label htmlFor={`n-${r.id}`} className="label">Note to the sponsor (needed if you decline)</label>
                    <input id={`n-${r.id}`} name="note" maxLength={300} className="input min-h-11" />
                    <div className="flex flex-wrap gap-2">
                      <SubmitButton name="decision" value="approve" className="btn btn-primary min-h-11">Approve</SubmitButton>
                      <SubmitButton name="decision" value="decline" className="btn btn-outline min-h-11">Decline</SubmitButton>
                    </div>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="live-h">
        <h2 id="live-h" className="text-xl font-extrabold">Live and paused ({live.length})</h2>
        {live.length === 0 ? <p className="mt-2 text-muted">None.</p> : (
          <ul className="mt-3 grid gap-3 min-[600px]:grid-cols-2">
            {live.map((r) => <li key={r.id} className="card p-4"><p className="text-xs text-muted">{SITE_NAMES[r.site]} · {r.status}</p><p className="font-bold [overflow-wrap:anywhere]">{r.title}</p><p className="text-sm text-muted">{bz.get(r.business_id)?.name} · set aside {pts(r.allocation)}</p></li>)}
          </ul>
        )}
      </section>

      <section className="card p-5" aria-labelledby="void-h">
        <h2 id="void-h" className="text-xl font-extrabold">Reverse a reward</h2>
        <p className="mt-1 text-sm text-muted">For a reward found to break the rules (own business, same household, fraud). The member sees it as &quot;Hindi natuloy&quot; with your reason. Nothing is deleted.</p>
        <form action={voidShareEvent} className="mt-3 grid gap-2 min-[600px]:grid-cols-[1fr_1fr_auto] min-[600px]:items-end">
          <div><label htmlFor="vk" className="label">Reward key</label><input id="vk" name="key" required className="input min-h-11 font-mono text-sm" placeholder="sv:… or ss:…" /></div>
          <div><label htmlFor="vr" className="label">Reason the member will see</label><input id="vr" name="reason" required minLength={3} maxLength={120} className="input min-h-11" /></div>
          <SubmitButton className="btn btn-danger min-h-11" pendingText="Reversing…">Reverse</SubmitButton>
        </form>
      </section>
    </div>
  );
}
