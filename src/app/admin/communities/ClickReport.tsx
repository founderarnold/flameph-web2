import Link from "next/link";
import { PLATFORMS, fmtCount, kindLabel, type ClickRow } from "@/lib/communities";

// Community Reach Phase 3 (0055): Join and Copy Link presses on the homepage and /impact, last 7 or 30 Manila days.
// Numbers only. Shown on Admin > Social media communities.

type Client = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> };

export async function ClickReport({ supabase, days }: { supabase: Client; days: 7 | 30 }) {
  const { data, error } = await supabase.rpc("community_click_report", { p_days: days });
  const missing = !!error && /community_click_report|does not exist|schema cache/i.test(error.message);
  const rows = ((data ?? []) as ClickRow[]).map((r) => ({ ...r, joins: Number(r.joins), copies: Number(r.copies) }));
  const byPlatform = new Map<string, { joins: number; copies: number }>();
  for (const r of rows) {
    const k = PLATFORMS[r.platform]?.label ?? r.platform;
    const t = byPlatform.get(k) ?? { joins: 0, copies: 0 };
    t.joins += r.joins; t.copies += r.copies; byPlatform.set(k, t);
  }
  const total = rows.reduce((a, r) => ({ joins: a.joins + r.joins, copies: a.copies + r.copies }), { joins: 0, copies: 0 });
  return (
    <section aria-labelledby="h-clicks" id="clicks" className="card scroll-mt-24 space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="h-clicks" className="text-lg font-bold">Button presses (last {days} days)</h2>
        <nav aria-label="Period" className="flex gap-2">
          {([7, 30] as const).map((d) => (
            <Link key={d} href={`/admin/communities?clicks=${d}#clicks`} aria-current={d === days ? "page" : undefined}
              className={`chip min-h-11 ${d === days ? "bg-primary text-primary-fg" : ""}`}>{d} days</Link>
          ))}
        </nav>
      </div>
      <p className="text-xs text-muted">How many people pressed Join / Follow / Subscribe or copied a community&apos;s link on the homepage and Impact page. One person counts once per community, button, page and day. Numbers only: no names, internet addresses or cookies. Joining itself happens on the platform, so this can&apos;t say who actually joined.</p>
      {missing ? <p className="text-sm text-muted">Counting starts once database change 0055 is applied.</p>
        : error ? <p className="text-sm text-danger">The numbers couldn&apos;t be loaded just now.</p>
        : rows.length === 0 ? <p className="text-sm text-muted">No presses yet in this period.</p> : (
        <>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg bg-bg-soft p-3"><dt className="text-xs text-muted">Join / Follow presses</dt><dd className="font-display text-2xl font-extrabold text-primary">{fmtCount(total.joins)}</dd></div>
            <div className="rounded-lg bg-bg-soft p-3"><dt className="text-xs text-muted">Links copied</dt><dd className="font-display text-2xl font-extrabold text-primary">{fmtCount(total.copies)}</dd></div>
            {[...byPlatform.entries()].map(([k, t]) => (
              <div key={k} className="rounded-lg bg-bg-soft p-3"><dt className="text-xs text-muted">{k}</dt><dd className="font-bold">{fmtCount(t.joins)} joins · {fmtCount(t.copies)} copies</dd></div>
            ))}
          </dl>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Top communities by button presses</caption>
              <thead className="text-muted"><tr><th scope="col" className="p-2">Community</th><th scope="col" className="p-2 text-right">Join</th><th scope="col" className="p-2 text-right">Copy</th><th scope="col" className="p-2 text-right">Homepage</th><th scope="col" className="p-2 text-right">Impact</th></tr></thead>
              <tbody>
                {rows.slice(0, 15).map((r) => (
                  <tr key={r.community_id} className="border-t border-line">
                    <th scope="row" className="p-2 font-semibold"><Link href={`/admin/communities/${r.community_id}`} className="break-words underline">{r.name}</Link><span className="block text-xs font-normal text-muted">{kindLabel(r)}</span></th>
                    <td className="p-2 text-right">{fmtCount(r.joins)}</td>
                    <td className="p-2 text-right">{fmtCount(r.copies)}</td>
                    <td className="p-2 text-right">{fmtCount(Number(r.home ?? 0))}</td>
                    <td className="p-2 text-right">{fmtCount(Number(r.impact ?? 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
