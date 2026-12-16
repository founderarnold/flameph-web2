import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { MetricDefinitions } from "@/components/sponsors/MetricParts";
import { getSettings } from "@/lib/settings";
import { sponsorFlags } from "@/lib/sponsor-flags";
import { clickRate, reportRange, type TotalRow } from "@/lib/ad-metrics";
import { campaignStatusLabel, placementLabel } from "@/lib/campaigns";
import { ymdLabel } from "@/lib/promotion";

export const metadata = { title: "Sponsor and ad reports", robots: { index: false } };

// Admin > Sponsors > Reports (Workshop Pilot Phase 8, 0052): views, clicks and kiosk QR scans per campaign and place
// for a date range. Numbers only: no visitor, attendee, name or contact is stored or shown. Admins only.

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await searchParams;
  const ctx = await adminContext(["super_admin", "admin"]);
  const r = reportRange(sp.from, sp.to);
  const { data, error } = await ctx.supabase.rpc("ad_report_totals", { p_from: r.from, p_to: r.to });
  const rows = ((data ?? []) as TotalRow[]).map((x) => ({ ...x, views: Number(x.views), clicks: Number(x.clicks), qr_scans: Number(x.qr_scans) }));
  const flags = sponsorFlags((await getSettings()).sponsor_pilot);
  const sum = rows.reduce((a, x) => ({ views: a.views + x.views, clicks: a.clicks + x.clicks, qr_scans: a.qr_scans + x.qr_scans }), { views: 0, clicks: 0, qr_scans: 0 });
  const q = `from=${r.from}&to=${r.to}`;
  return (
    <div className="space-y-4">
      <p><Link href="/admin/sponsors" className="font-semibold text-primary underline">← Sponsors</Link></p>
      <h1 className="text-2xl font-extrabold text-primary">Sponsor and ad reports</h1>
      <p className="max-w-3xl text-muted">Views, clicks and kiosk QR scans for each card and place, {ymdLabel(r.from)} to {ymdLabel(r.to)} (Philippine days). Numbers only. A sponsor or advertiser sees the same numbers for their own cards on their campaign page while the Reports switch is on.</p>
      {!flags.reports && <Notice tone="info">The Reports switch is OFF in Admin &gt; Settings: sponsors and advertisers do not see their numbers yet. You (admins) always can. Counting itself happens only while a place is switched on.</Notice>}
      {error && <Notice tone="danger">Could not load the report. If database change 0052 is not applied yet, this page stays empty.</Notice>}
      <form className="card flex flex-wrap items-end gap-3 p-4" method="get">
        <label className="block"><span className="text-sm font-semibold">From</span><input type="date" name="from" defaultValue={r.from} className="input mt-1" /></label>
        <label className="block"><span className="text-sm font-semibold">To</span><input type="date" name="to" defaultValue={r.to} className="input mt-1" /></label>
        <button className="btn btn-primary btn-sm min-h-11">Show</button>
        <a href={`/admin/sponsors/reports/export?${q}`} download className="btn btn-outline btn-sm min-h-11">Download CSV</a>
      </form>
      <div className="grid gap-3 sm:grid-cols-3">
        {[["Views", sum.views], ["Clicks", sum.clicks], ["Kiosk QR scans", sum.qr_scans]].map(([k, v]) => (
          <div key={k as string} className="card p-4"><p className="text-sm font-semibold text-muted">{k}</p><p className="text-2xl font-extrabold tabular-nums">{(v as number).toLocaleString("en-PH")}</p></div>
        ))}
      </div>
      {rows.length === 0 ? <p className="card p-5 text-muted">No views, clicks or scans in these dates.</p> : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <caption className="sr-only">Totals per card and place</caption>
            <thead><tr className="border-b border-line bg-bg-soft"><th scope="col" className="p-3">Card</th><th scope="col" className="p-3">Place</th><th scope="col" className="p-3 text-right">Views</th>
              <th scope="col" className="p-3 text-right">Clicks</th><th scope="col" className="p-3 text-right">Click rate</th><th scope="col" className="p-3 text-right">QR scans</th><th scope="col" className="p-3">Days counted</th></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={`${x.campaign_id}-${x.placement}`} className="border-b border-line/60 align-top">
                  <td className="p-3"><Link href={`/admin/sponsors/campaigns/${x.campaign_id}`} className="font-bold text-primary underline [overflow-wrap:anywhere]">{x.headline}</Link>
                    <span className="block text-muted">{x.business_name} · {x.label} · {campaignStatusLabel(x.status)}</span></td>
                  <td className="p-3">{placementLabel(x.placement)}</td>
                  <td className="p-3 text-right tabular-nums">{x.views.toLocaleString("en-PH")}</td><td className="p-3 text-right tabular-nums">{x.clicks.toLocaleString("en-PH")}</td>
                  <td className="p-3 text-right tabular-nums">{x.placement === "kiosk_qr" ? "–" : clickRate(x.clicks, x.views)}</td><td className="p-3 text-right tabular-nums">{x.qr_scans.toLocaleString("en-PH")}</td>
                  <td className="p-3">{x.days} ({ymdLabel(x.first_day)}{x.last_day !== x.first_day ? ` to ${ymdLabel(x.last_day)}` : ""})</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <MetricDefinitions />
    </div>
  );
}
