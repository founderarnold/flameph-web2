import { adminContext } from "@/lib/admin/guard";
import { csv, reportRange, type TotalRow } from "@/lib/ad-metrics";
import { placementLabel } from "@/lib/campaigns";

export const dynamic = "force-dynamic";

/** Admin > Sponsors > Reports as a CSV file (Workshop Pilot Phase 8). Numbers only. Admins only. */
export async function GET(req: Request) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const u = new URL(req.url);
  const r = reportRange(u.searchParams.get("from") ?? undefined, u.searchParams.get("to") ?? undefined);
  const { data } = await ctx.supabase.rpc("ad_report_totals", { p_from: r.from, p_to: r.to });
  const rows = (data ?? []) as TotalRow[];
  await ctx.audit("ad_report_export", "ad_metrics_daily", undefined, { from: r.from, to: r.to, rows: rows.length });
  const body = csv([
    ["from", "to", "business", "card", "label", "status", "place", "views", "clicks", "kiosk QR scans", "days counted"],
    ...rows.map((x) => [r.from, r.to, x.business_name, x.headline, x.label, x.status, placementLabel(x.placement), x.views, x.clicks, x.qr_scans, x.days]),
  ]);
  return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "private, no-store",
    "content-disposition": `attachment; filename="flameph-sponsor-report-${r.from}-to-${r.to}.csv"` } });
}
