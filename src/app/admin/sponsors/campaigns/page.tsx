import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { getSettings } from "@/lib/settings";
import { sponsorFlags, AD_PLACEMENT_KEYS } from "@/lib/sponsor-flags";
import { CAMPAIGN_STATUS, campaignError, campaignStatusLabel, kindLabel, packageLabel } from "@/lib/campaigns";

export const metadata = { title: "Campaigns", robots: { index: false } };

// Admin > Sponsors > Campaigns (Workshop Pilot Phase 6): every Workshop Sponsor card and Advertisement sent for review
// (drafts stay private to their owner). Admins only: final approval is the FLAME PH team's.

type Row = { id: string; kind: string; status: string; headline: string; business_name: string; owner_name: string | null; event_title: string | null;
  requested_package: string | null; package: string | null; pause_reason: string | null; problems: string[]; submitted_at: string | null; updated_at: string };
const FILTERS = ["", "submitted", "approved", "paused", "rejected", "ended"];
const day = (iso: string) => new Date(iso).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium" });

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const ctx = await adminContext(["super_admin", "admin"]);
  const status = FILTERS.includes(sp.status ?? "") ? sp.status ?? "" : "";
  const { data, error } = await ctx.supabase.rpc("campaign_admin_list", { p_status: status || null });
  const rows = (data ?? []) as Row[];
  const flags = sponsorFlags((await getSettings()).sponsor_pilot);
  const placementsOn = AD_PLACEMENT_KEYS.filter((k) => flags.placements[k]).length;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-primary">Campaigns</h1>
      <p className="max-w-3xl text-muted">Workshop Sponsor cards and Advertisements made from members&apos; public listings. Approve, reject with a reason, or pause. Every check runs again when you approve and every time a card is shown; a card whose listing, picture or link stops being public stops showing at once and is paused within the hour.</p>
      {!flags.campaigns && <Notice tone="info">The campaign builder is OFF in Admin &gt; Settings, so members cannot make or send cards. Cards already here stay.</Notice>}
      {placementsOn === 0 && <Notice tone="info">Every ad placement is OFF in Admin &gt; Settings, so approved cards are not shown anywhere yet.</Notice>}
      {error && <Notice tone="danger">{campaignError("not_allowed")}</Notice>}
      <div className="flex flex-wrap gap-2"><Link href="/admin/sponsors" className="btn btn-outline btn-sm">← Sponsor applications</Link></div>
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => <Link key={f || "all"} href={f ? `/admin/sponsors/campaigns?status=${f}` : "/admin/sponsors/campaigns"} aria-current={status === f ? "page" : undefined} className={`chip ${status === f ? "bg-primary text-primary-fg" : ""}`}>{f ? campaignStatusLabel(f) : "All sent"}</Link>)}
      </nav>
      {rows.length === 0 ? <p className="card p-5 text-muted">No campaigns{status ? ` with status ${campaignStatusLabel(status)}` : ""}.</p> : (
        <ul className="grid gap-3">
          {rows.map((r) => (
            <li key={r.id}><Link href={`/admin/sponsors/campaigns/${r.id}`} className="card grid gap-2 p-4 hover:bg-bg-soft sm:grid-cols-[minmax(0,1fr)_auto]">
              <span className="min-w-0">
                <strong className="[overflow-wrap:anywhere]">{r.headline}</strong>
                <span className="block text-sm text-muted">{kindLabel(r.kind)} · {r.business_name}{r.owner_name ? ` (${r.owner_name})` : ""}{r.event_title ? ` · ${r.event_title}` : ""} · {r.package ? packageLabel(r.package) : `${packageLabel(r.requested_package)} asked for`} · {day(r.submitted_at ?? r.updated_at)}</span>
                {r.problems.filter((p) => p !== "package_missing").length > 0 && r.status !== "ended" && <span className="mt-1 block text-sm font-semibold text-flame-strong">Check: {campaignError(r.problems.filter((p) => p !== "package_missing")[0])}</span>}
              </span>
              <span className={`chip h-fit ${CAMPAIGN_STATUS[r.status]?.tone === "ok" ? "bg-ok-soft" : CAMPAIGN_STATUS[r.status]?.tone === "warn" ? "bg-warn-soft" : ""}`}>{campaignStatusLabel(r.status)}</span>
            </Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
