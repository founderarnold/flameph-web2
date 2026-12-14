import Link from "next/link";
import { Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { sponsorFlags } from "@/lib/sponsor-flags";
import { CAMPAIGN_STATUS, campaignError, campaignStatusLabel, kindLabel } from "@/lib/campaigns";
import { builderOptions } from "@/lib/campaigns-server";

export const metadata = { title: "My campaigns", robots: { index: false } };

// The member's Workshop Sponsor cards and Advertisements (Workshop Pilot Phase 6). While the campaign builder switch is
// off the page only says so (and still lists anything saved earlier); nothing links here until it is on.

type Row = { id: string; kind: string; status: string; headline: string; business_name: string; event_title: string | null; starts_at: string | null; ends_at: string | null; pause_reason: string | null; problems: string[]; updated_at: string };
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium" }) : null);

export default async function Page({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireUser("/account/campaigns");
  const [flags, mine, opts] = await Promise.all([
    getSettings().then((s) => sponsorFlags(s.sponsor_pilot)),
    supabase.rpc("campaign_mine"),
    builderOptions(supabase),
  ]);
  const rows = (mine.data ?? []) as Row[];
  const canBuild = flags.campaigns && (opts?.businesses.length ?? 0) > 0;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-primary">My campaigns</h1>
      <p className="max-w-3xl text-muted">Make a card for your business from your public listing: a <strong>Workshop Sponsor</strong> card if you are a confirmed sponsor, or an <strong>Advertisement</strong>. The FLAME PH team approves every card before it shows. No payment is made on this website.</p>
      {sp.err && <Notice tone="danger">{campaignError(sp.err)}</Notice>}
      {!flags.campaigns && <Notice tone="info">The campaign builder is not open yet. Anything you saved before stays here.</Notice>}
      {flags.campaigns && opts && opts.businesses.length === 0 && (
        <Notice tone="info">You need a business listing that is public on the directory first.{opts.not_public_count > 0 ? " Your listing is not public yet." : ""} <Link href="/account/business" className="font-semibold underline">Open my business listing</Link></Notice>
      )}
      {flags.campaigns && opts && !opts.verified && <Notice tone="warn">Please confirm your email address first. You can ask for a new link in Account.</Notice>}
      {canBuild && (
        <div className="flex flex-wrap gap-2">
          {opts!.sponsorships.length > 0 && <Link href="/account/campaigns/new?kind=workshop_sponsor" className="btn btn-primary">New Workshop Sponsor card</Link>}
          <Link href="/account/campaigns/new?kind=paid_ad" className="btn btn-outline">New Advertisement</Link>
        </div>
      )}
      {rows.length === 0 ? <p className="card p-5 text-muted">No campaigns yet.</p> : (
        <ul className="grid gap-3">
          {rows.map((r) => (
            <li key={r.id}><Link href={`/account/campaigns/${r.id}`} className="card grid gap-2 p-4 hover:bg-bg-soft sm:grid-cols-[minmax(0,1fr)_auto]">
              <span className="min-w-0">
                <strong className="[overflow-wrap:anywhere]">{r.headline}</strong>
                <span className="block text-sm text-muted">{kindLabel(r.kind)} · {r.business_name}{r.event_title ? ` · ${r.event_title}` : ""}{r.starts_at || r.ends_at ? ` · ${day(r.starts_at) ?? "now"} to ${day(r.ends_at) ?? "no end date"}` : ""}</span>
                {r.problems.length > 0 && r.status !== "ended" && <span className="mt-1 block text-sm font-semibold text-flame-strong">{campaignError(r.problems[0])}</span>}
              </span>
              <span className={`chip h-fit ${CAMPAIGN_STATUS[r.status]?.tone === "ok" ? "bg-ok-soft" : CAMPAIGN_STATUS[r.status]?.tone === "warn" ? "bg-warn-soft" : ""}`}>{campaignStatusLabel(r.status)}</span>
            </Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
