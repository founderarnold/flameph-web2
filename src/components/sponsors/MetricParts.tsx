import { METRIC_DEFINITIONS, clickRate, totalsByPlacement, type MetricRow } from "@/lib/ad-metrics";
import { placementLabel } from "@/lib/campaigns";

// Workshop Pilot Phase 8 (0052): the numbers table and the "what each number counts" box. Used on the owner's campaign
// page and in Admin > Sponsors > Reports, so both read the same way. Numbers only.

export function MetricDefinitions({ compact = false }: { compact?: boolean }) {
  const d = METRIC_DEFINITIONS;
  return (
    <details className="rounded-xl bg-bg-soft p-4 text-sm" open={!compact}>
      <summary className="cursor-pointer font-bold">What each number counts</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>{d.views}</li><li>{d.clicks}</li><li>{d.qr_scans}</li><li>{d.click_rate}</li><li>{d.scope}</li><li>{d.privacy}</li>
      </ul>
    </details>
  );
}

export function MetricTable({ rows, caption }: { rows: MetricRow[]; caption: string }) {
  const t = totalsByPlacement(rows);
  if (t.rows.length === 0) return <p className="text-sm text-muted">No views, clicks or scans yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[28rem] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead><tr className="border-b border-line"><th scope="col" className="py-2 pr-3">Place</th><th scope="col" className="py-2 pr-3 text-right">Views</th>
          <th scope="col" className="py-2 pr-3 text-right">Clicks</th><th scope="col" className="py-2 pr-3 text-right">Click rate</th><th scope="col" className="py-2 text-right">QR scans</th></tr></thead>
        <tbody>
          {t.rows.map((r) => (
            <tr key={r.placement} className="border-b border-line/60"><th scope="row" className="py-2 pr-3 font-semibold">{placementLabel(r.placement)}</th>
              <td className="py-2 pr-3 text-right tabular-nums">{r.views.toLocaleString("en-PH")}</td><td className="py-2 pr-3 text-right tabular-nums">{r.clicks.toLocaleString("en-PH")}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{r.placement === "kiosk_qr" ? "–" : clickRate(r.clicks, r.views)}</td><td className="py-2 text-right tabular-nums">{r.qr_scans.toLocaleString("en-PH")}</td></tr>
          ))}
        </tbody>
        {t.rows.length > 1 && (
          <tfoot><tr className="font-extrabold"><th scope="row" className="py-2 pr-3">All places</th><td className="py-2 pr-3 text-right tabular-nums">{t.all.views.toLocaleString("en-PH")}</td>
            <td className="py-2 pr-3 text-right tabular-nums">{t.all.clicks.toLocaleString("en-PH")}</td><td className="py-2 pr-3 text-right tabular-nums">{clickRate(t.all.clicks, t.all.views)}</td>
            <td className="py-2 text-right tabular-nums">{t.all.qr_scans.toLocaleString("en-PH")}</td></tr></tfoot>
        )}
      </table>
    </div>
  );
}
