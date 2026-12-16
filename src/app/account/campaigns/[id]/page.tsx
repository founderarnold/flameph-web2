import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice } from "@/components/ui";
import { CampaignBuilder } from "@/components/sponsors/CampaignBuilder";
import { CampaignChecks, CampaignHistory, CampaignPreview, CampaignStatus, CampaignWhereWhen, type CampaignDetail } from "@/components/sponsors/CampaignParts";
import { requireUser } from "@/lib/auth";
import { AREA_OPTIONS } from "@/lib/campaign-areas";
import { areasFromPlacements, campaignError, toManilaDay, type CampaignKind } from "@/lib/campaigns";
import { builderOptions } from "@/lib/campaigns-server";
import { INDUSTRY_NAMES } from "@/lib/industries";
import { KioskQr } from "@/components/sponsors/KioskQr";
import { MetricDefinitions, MetricTable } from "@/components/sponsors/MetricParts";
import type { MetricRow } from "@/lib/ad-metrics";
import { pauseCampaign, resumeCampaign, saveCampaign, submitCampaign } from "../actions";

export const metadata = { title: "My campaign", robots: { index: false } };

// One campaign, for its owner (Workshop Pilot Phase 6): status, every check, the preview exactly as visitors would see
// it, places and dates, pause / resume, edit (sends it back to review) and the history. Another member gets "not found".

const DONE: Record<string, string> = {
  saved: "Saved as a draft. Check the preview, then send it for review.",
  submitted: "Sent for review. The FLAME PH team checks it before it can show.",
  paused: "Paused. Your card is not showing.",
  resumed: "Resumed. Your card can show again in its places and dates.",
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase } = await requireUser(`/account/campaigns/${id}`);
  const { data, error } = await supabase.rpc("campaign_detail", { p_campaign: id });
  if (error || !data) notFound();
  const x = data as CampaignDetail;
  const c = x.campaign;
  // Phase 8 (0052): the owner's own numbers (only while the Reports switch is on; otherwise the database refuses and
  // nothing shows) and the printable kiosk QR code for a sponsor card with a kiosk QR place.
  const [opts, numbers, qr] = await Promise.all([
    x.can.edit ? builderOptions(supabase) : Promise.resolve(null),
    supabase.rpc("ad_campaign_report", { p_campaign: id }),
    supabase.rpc("ad_has_kiosk_qr", { p_campaign: id }),
  ]);
  const canEdit = !!opts?.on && opts.businesses.some((b) => b.id === c.business_id);
  const firstCat = x.placements.find((p) => p.category)?.category ?? "";
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-primary [overflow-wrap:anywhere]">{c.headline}</h1>
      {sp.done && DONE[sp.done] && <Notice tone="ok">{DONE[sp.done]}</Notice>}
      {sp.err && <Notice tone="danger">{campaignError(sp.err)}</Notice>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <div className="card space-y-3 p-5"><CampaignStatus x={x} /><CampaignChecks problems={x.problems} status={c.status} />
            <div className="flex flex-wrap gap-2">
              {x.can.submit && <form action={submitCampaign}><input type="hidden" name="campaign_id" value={c.id} /><button className="btn btn-primary btn-sm">Send for review</button></form>}
              {x.can.pause && <form action={pauseCampaign}><input type="hidden" name="campaign_id" value={c.id} /><button className="btn btn-outline btn-sm">Pause my card</button></form>}
              {x.can.resume && <form action={resumeCampaign}><input type="hidden" name="campaign_id" value={c.id} /><button className="btn btn-primary btn-sm">Resume my card</button></form>}
            </div>
          </div>
          <div className="card p-5"><h2 className="mb-3 text-lg font-extrabold">Where and when</h2><CampaignWhereWhen x={x} /></div>
        </div>
        <aside className="min-w-0 space-y-5">
          <div><h2 className="mb-2 text-lg font-extrabold">Preview</h2><CampaignPreview x={x} /></div>
          {!numbers.error && (
            <div className="card space-y-3 p-5">
              <h2 className="text-lg font-extrabold">Your numbers</h2>
              <MetricTable rows={(numbers.data ?? []) as MetricRow[]} caption="Your card's totals per place" />
              <MetricDefinitions compact />
            </div>
          )}
          {qr.data === true && c.status === "approved" && <KioskQr campaignId={c.id} business={x.card.business_name} />}
          <div className="card p-5"><h2 className="mb-3 text-lg font-extrabold">History</h2><CampaignHistory items={x.history} /></div>
        </aside>
      </div>

      {canEdit && opts && (
        <details id="edit" className="card p-5" open={c.status === "draft" || c.status === "rejected"}>
          <summary className="cursor-pointer text-lg font-extrabold">Edit this card</summary>
          {c.status !== "draft" && c.status !== "rejected" && <p className="mt-2 text-sm text-muted">Saving a change takes the card off the site until the FLAME PH team approves it again.</p>}
          <div className="mt-4">
            <CampaignBuilder action={saveCampaign} businesses={opts.businesses.filter((b) => b.id === c.business_id)} packages={opts.packages}
              sponsorships={opts.sponsorships.filter((s) => s.application_id === c.application_id)} areaOptions={AREA_OPTIONS} industries={INDUSTRY_NAMES} locked
              initial={{
                campaign_id: c.id, request_key: c.id, kind: c.kind as CampaignKind, business_id: c.business_id, application_id: c.application_id ?? "",
                package: c.requested_package ?? "", source: `${c.source_kind}:${c.source_ref ?? ""}`, image_path: c.image_path ?? "", image_alt: c.image_alt ?? "",
                headline: c.headline, body: c.body ?? "", cta: c.cta, destination_url: c.destination_url, starts: toManilaDay(c.starts_at), ends: toManilaDay(c.ends_at),
                placements: [...new Set(x.placements.map((p) => p.placement))], areas: areasFromPlacements(x.placements), category: firstCat,
              }} />
          </div>
        </details>
      )}
      <p><Link href="/account/campaigns" className="font-semibold text-primary underline">← My campaigns</Link></p>
    </div>
  );
}
