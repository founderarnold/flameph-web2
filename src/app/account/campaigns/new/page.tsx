import Link from "next/link";
import { randomUUID } from "node:crypto";
import { Notice } from "@/components/ui";
import { CampaignBuilder } from "@/components/sponsors/CampaignBuilder";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { sponsorFlags } from "@/lib/sponsor-flags";
import { AREA_OPTIONS } from "@/lib/campaign-areas";
import { CAMPAIGN_KINDS, campaignError, type CampaignKind } from "@/lib/campaigns";
import { builderOptions } from "@/lib/campaigns-server";
import { INDUSTRY_NAMES } from "@/lib/industries";
import { saveCampaign } from "../actions";

export const metadata = { title: "New campaign", robots: { index: false } };

// New Workshop Sponsor card (?kind=workshop_sponsor, optionally &application=<confirmed application>) or
// Advertisement (?kind=paid_ad). Workshop Pilot Phase 6.

export default async function Page({ searchParams }: { searchParams: Promise<{ kind?: string; application?: string; err?: string }> }) {
  const sp = await searchParams;
  const kind: CampaignKind = sp.kind === "workshop_sponsor" ? "workshop_sponsor" : "paid_ad";
  const { supabase } = await requireUser(`/account/campaigns/new?kind=${kind}`);
  const [flags, opts] = await Promise.all([getSettings().then((s) => sponsorFlags(s.sponsor_pilot)), builderOptions(supabase)]);
  const back = <p><Link href="/account/campaigns" className="font-semibold text-primary underline">← My campaigns</Link></p>;
  const stop = (msg: React.ReactNode) => <div className="space-y-4"><h1 className="text-2xl font-extrabold text-primary">New {CAMPAIGN_KINDS[kind].label}</h1><Notice tone="info">{msg}</Notice>{back}</div>;
  if (!flags.campaigns || !opts?.on) return stop("The campaign builder is not open yet.");
  if (!opts.verified) return stop("Please confirm your email address first. You can ask for a new link in Account.");
  if (opts.businesses.length === 0) return stop(<>You need a business listing that is public on the directory first. <Link href="/account/business" className="underline">Open my business listing</Link></>);
  const sponsorships = opts.sponsorships.filter((s) => opts.businesses.some((b) => b.id === s.business_id));
  if (kind === "workshop_sponsor" && sponsorships.length === 0) {
    return stop(<>A Workshop Sponsor card needs a sponsorship the FLAME PH team has confirmed, for a listing that is public. <Link href="/get-involved/sponsor-event" className="underline">Sponsor an event</Link> or make an Advertisement instead.</>);
  }
  const first = sponsorships.find((s) => s.application_id === sp.application) ?? sponsorships[0];
  const biz = kind === "workshop_sponsor" ? opts.businesses.find((b) => b.id === first.business_id)! : opts.businesses[0];
  const linkFor = (k: string) => biz.destinations.find((d) => d.key === k)?.url;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-primary">New {CAMPAIGN_KINDS[kind].label}</h1>
      <p className="max-w-3xl text-muted">{CAMPAIGN_KINDS[kind].text}</p>
      {sp.err && <Notice tone="danger">{campaignError(sp.err)}</Notice>}
      <CampaignBuilder action={saveCampaign} businesses={opts.businesses} sponsorships={sponsorships} packages={opts.packages}
        areaOptions={AREA_OPTIONS} industries={INDUSTRY_NAMES} locked={false}
        initial={{
          request_key: randomUUID(), kind, business_id: biz.id, application_id: kind === "workshop_sponsor" ? first.application_id : "",
          package: "", source: "listing:", image_path: biz.images[0]?.path ?? "", image_alt: "", headline: "", body: "", cta: "Learn more",
          destination_url: linkFor("listing") ?? biz.destinations[0]?.url ?? "", starts: "", ends: "", placements: [], areas: [], category: "",
        }} />
      {back}
    </div>
  );
}
