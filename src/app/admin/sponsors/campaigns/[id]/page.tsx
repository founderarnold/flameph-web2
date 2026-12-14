import Link from "next/link";
import { notFound } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { CampaignChecks, CampaignHistory, CampaignPreview, CampaignStatus, CampaignWhereWhen, type CampaignDetail } from "@/components/sponsors/CampaignParts";
import { ROTATION_POLICIES, campaignError, placementLabel, type BuilderPackage } from "@/lib/campaigns";
import { KioskQr } from "@/components/sponsors/KioskQr";
import { MetricDefinitions, MetricTable } from "@/components/sponsors/MetricParts";
import type { MetricRow } from "@/lib/ad-metrics";
import { resumeCampaignAdmin, reviewCampaign, shareCampaignInFeed } from "../../actions";

export const metadata = { title: "Campaign review", robots: { index: false } };

// Admin > Sponsors > Campaigns > one campaign (Workshop Pilot Phase 6): the card exactly as visitors would see it,
// every check, places and dates, and the review: approve with a package, rotation share and policy; reject with a
// reason; pause; resume. A paid Advertisement can never be given a sponsor package or pinned (the database refuses).

const DONE: Record<string, string> = { approve: "Approved. The card shows in its places and dates while each placement switch is on.", reject: "Not approved. The owner sees your reason.", pause: "Paused. The card is not showing.", resume: "Resumed.",
  feed_on: "Shared in the ecosystem feed. Other FLAME PH sites and the social media team can use this exact card while the feed switch is on. Nothing is posted automatically.",
  feed_off: "Taken out of the ecosystem feed." };
type FeedState = { approved_at: string | null; changed_since: boolean; in_feed: boolean; switch_on: boolean };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await adminContext(["super_admin", "admin"]);
  const [{ data, error }, pk, feedRes, numbers, qr] = await Promise.all([
    ctx.supabase.rpc("campaign_detail", { p_campaign: id }),
    ctx.supabase.from("ad_packages").select("key,kind,label,sponsor_tier,placements,max_weight,allow_pinned,max_areas").order("sort"),
    // Phase 8 (0052): feed state, numbers and the kiosk QR. Before 0052 is applied these simply come back empty.
    ctx.supabase.rpc("ad_feed_state", { p_campaign: id }),
    ctx.supabase.rpc("ad_campaign_report", { p_campaign: id }),
    ctx.supabase.rpc("ad_has_kiosk_qr", { p_campaign: id }),
  ]);
  const feed = (feedRes.data ?? null) as FeedState | null;
  if (error || !data) notFound();
  const x = data as CampaignDetail;
  const c = x.campaign;
  const packages = ((pk.data ?? []) as BuilderPackage[]).filter((p) => p.kind === c.kind);
  const current = packages.find((p) => p.key === (c.package ?? c.requested_package));
  const open = c.status === "submitted" || c.status === "paused";
  return (
    <div className="space-y-5">
      <p><Link href="/admin/sponsors/campaigns" className="font-semibold text-primary underline">← Campaigns</Link></p>
      <h1 className="text-2xl font-extrabold text-primary [overflow-wrap:anywhere]">{c.headline}</h1>
      <p className="text-muted">{x.card.business_name} · <Link href={`/members/${x.card.business_slug}`} className="underline" target="_blank">open the public listing</Link>
        {c.application_id && <> · <Link href={`/admin/sponsors/${c.application_id}`} className="underline">sponsor application and accepted offer</Link></>}</p>
      {sp.done && DONE[sp.done] && <Notice tone="ok">{DONE[sp.done]}</Notice>}
      {sp.err && <Notice tone="danger">{campaignError(sp.err)}</Notice>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <div className="card space-y-3 p-5"><CampaignStatus x={x} /><CampaignChecks problems={x.problems} status={c.status} /></div>
          <div className="card p-5"><h2 className="mb-3 text-lg font-extrabold">Where and when</h2><CampaignWhereWhen x={x} /></div>

          {open && (
            <form id="review" action={reviewCampaign} className="card scroll-mt-24 space-y-3 p-5">
              <input type="hidden" name="campaign_id" value={c.id} />
              <h2 className="text-lg font-extrabold">{c.status === "paused" ? "Approve again" : "Review"}</h2>
              <label className="block"><span className="font-semibold">Package</span>
                <select name="package" defaultValue={c.package ?? c.requested_package ?? ""} className="input mt-1 w-full">
                  {packages.map((p) => <option key={p.key} value={p.key}>{p.label}: {p.placements.map(placementLabel).join(", ")} (share up to {p.max_weight}{p.allow_pinned ? ", may pin" : ""})</option>)}
                </select>
                {c.kind === "workshop_sponsor" && <span className="mt-1 block text-sm text-muted">A sponsor card&apos;s package must match the tier in the offer the sponsor accepted.</span>}
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block"><span className="font-semibold">Rotation share (1 to {current?.max_weight ?? 10})</span>
                  <input type="number" name="weight" min={1} max={current?.max_weight ?? 10} defaultValue={Math.min(c.rotation_weight, current?.max_weight ?? 10)} className="input mt-1 w-full" /></label>
                <label className="block"><span className="font-semibold">Rotation policy</span>
                  <select name="policy" defaultValue={c.rotation_policy} className="input mt-1 w-full">
                    {Object.entries(ROTATION_POLICIES).filter(([k]) => k !== "pinned" || c.kind === "workshop_sponsor").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select></label>
              </div>
              <label className="block"><span className="font-semibold">Note to the owner (needed to reject)</span>
                <textarea name="note" rows={2} maxLength={1000} className="input mt-1 w-full" /></label>
              <div className="flex flex-wrap gap-2">
                <button name="decision" value="approve" className="btn btn-primary">Approve</button>
                <button name="decision" value="reject" className="btn btn-outline">Not approved</button>
              </div>
              <p className="text-sm text-muted">Approval checks again: public listing, published mini-website or product, public picture, the link goes to the business&apos;s own public page, pilot areas, package places and areas{c.kind === "workshop_sponsor" ? ", and the places and dates in the accepted offer" : ""}.</p>
            </form>
          )}
          {c.status === "approved" && (
            <form id="review" action={reviewCampaign} className="card space-y-3 p-5">
              <input type="hidden" name="campaign_id" value={c.id} />
              <h2 className="text-lg font-extrabold">Pause or withdraw approval</h2>
              <label className="block"><span className="font-semibold">Note to the owner</span><textarea name="note" rows={2} maxLength={1000} className="input mt-1 w-full" /></label>
              <div className="flex flex-wrap gap-2">
                <button name="decision" value="pause" className="btn btn-outline">Pause</button>
                <button name="decision" value="reject" className="btn btn-outline">Withdraw approval (reason needed)</button>
              </div>
            </form>
          )}
          {c.status === "paused" && c.package && (
            <form action={resumeCampaignAdmin} className="card space-y-2 p-5">
              <input type="hidden" name="campaign_id" value={c.id} />
              <p className="text-sm">Resume with the same package and rotation. Every check runs again.</p>
              <button className="btn btn-outline btn-sm">Resume</button>
            </form>
          )}
        </div>
        <aside className="min-w-0 space-y-5">
          <div><h2 className="mb-2 text-lg font-extrabold">The card visitors see</h2><CampaignPreview x={x} /></div>
          {feed && (
            <div id="feed" className="card scroll-mt-24 space-y-2 p-5">
              <h2 className="text-lg font-extrabold">Ecosystem feed</h2>
              <p className="text-sm text-muted">Share this exact card with the other FLAME PH websites (MarketplacePH.com, NegosyoDepot.com, ManagersPizza.com) and the social media team through the read-only feed. Public card fields only. Sharing never posts anything; each post is planned in the promotion checklist.</p>
              <p className="text-sm font-semibold">{feed.in_feed ? "In the feed now." : feed.changed_since ? "Taken out: the card changed after it was shared. Share it again to put it back." : feed.approved_at ? "Shared, but not in the feed now (not approved, outside its dates, or a check fails)." : "Not shared."}{!feed.switch_on && " The feed switch is OFF, so the feed is empty for everyone."}</p>
              <form action={shareCampaignInFeed}>
                <input type="hidden" name="campaign_id" value={c.id} /><input type="hidden" name="on" value={feed.in_feed || (feed.approved_at && !feed.changed_since) ? "0" : "1"} />
                {feed.in_feed || (feed.approved_at && !feed.changed_since)
                  ? <button className="btn btn-outline btn-sm min-h-11">Take out of the feed</button>
                  : <button className="btn btn-primary btn-sm min-h-11" disabled={c.status !== "approved"}>Share this card in the feed</button>}
              </form>
              {c.status !== "approved" && <p className="text-sm text-muted">Only an approved card can be shared.</p>}
            </div>
          )}
          {!numbers.error && (
            <div className="card space-y-3 p-5">
              <h2 className="text-lg font-extrabold">Views, clicks and scans</h2>
              <MetricTable rows={(numbers.data ?? []) as MetricRow[]} caption="Totals per place since the card started" />
              <MetricDefinitions compact />
            </div>
          )}
          {qr.data === true && <KioskQr campaignId={c.id} business={x.card.business_name} />}
          <div className="card p-5"><h2 className="mb-3 text-lg font-extrabold">History</h2><CampaignHistory items={x.history} /></div>
        </aside>
      </div>
    </div>
  );
}
