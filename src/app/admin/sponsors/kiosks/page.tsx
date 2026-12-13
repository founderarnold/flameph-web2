import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { getSettings } from "@/lib/settings";
import { sponsorFlags } from "@/lib/sponsor-flags";
import { sponsorError } from "@/lib/sponsors";
import { sessionWhen } from "@/lib/workshops";
import { removeKiosk, saveKiosk } from "../actions";

export const metadata = { title: "Kiosks", robots: { index: false } };

// Admin > Sponsors > Kiosks (Workshop Pilot Phase 5): the booths the venue approved for each open event the coordinator
// covers. A kiosk is given to a sponsor only at final approval, one at a time; a given kiosk cannot be removed.

type Ev = { id: string; title: string; starts_at: string; venue: string | null; city: string | null; kiosks: number; kiosks_free: number; kiosks_given: number };
type K = { id: string; label: string; venue_approved: boolean; allows_sampling: boolean; allows_selling: boolean; has_power: boolean; map_url: string | null; application_id: string | null; business_name: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<{ event?: string; err?: string; saved?: string; removed?: string }> }) {
  const sp = await searchParams;
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const flags = sponsorFlags((await getSettings()).sponsor_pilot);
  const { data } = await ctx.supabase.rpc("sponsor_kiosk_events");
  const events = (data ?? []) as Ev[];
  const ev = events.find((e) => e.id === sp.event) ?? null;
  let kiosks: K[] = [];
  if (ev) kiosks = ((await ctx.supabase.rpc("event_kiosk_list", { p_event: ev.id })).data ?? []) as K[];
  const yes = (b: boolean, t: string) => (b ? t : null);
  return (
    <div className="max-w-4xl space-y-4">
      <p><Link href="/admin/sponsors" className="font-semibold text-primary underline">← Sponsors</Link></p>
      <h1 className="text-2xl font-extrabold text-primary">Kiosks per event</h1>
      <p className="text-muted">Add the booths the venue has approved. Sponsors never get a kiosk by applying: one is given only at final team approval, and two approvals at the same moment can never get the same kiosk.</p>
      {!flags.kiosks && <Notice tone="info">Kiosks are OFF in Admin &gt; Settings: you can see kiosks, but adding them is refused and visitors do not see kiosk numbers.</Notice>}
      {sp.err && <Notice tone="danger">{sponsorError(sp.err)}</Notice>}
      {sp.saved && <Notice tone="ok">Kiosk saved.</Notice>}
      {sp.removed && <Notice tone="ok">Kiosk removed.</Notice>}
      {events.length === 0 ? <p className="card p-5 text-muted">No open published event in your area.</p> : (
        <ul className="grid gap-2">
          {events.map((e) => (
            <li key={e.id}><Link href={`/admin/sponsors/kiosks?event=${e.id}#kiosks`} aria-current={ev?.id === e.id ? "page" : undefined} className={`card flex flex-wrap justify-between gap-2 p-4 hover:bg-bg-soft ${ev?.id === e.id ? "border-2 border-primary" : ""}`}>
              <span><strong>{e.title}</strong><span className="block text-sm text-muted">{sessionWhen(e.starts_at, null)}{e.venue ? ` · ${e.venue}` : ""}{e.city ? `, ${e.city}` : ""}</span></span>
              <span className="chip h-fit">{e.kiosks} kiosks · {e.kiosks_free} free · {e.kiosks_given} given</span></Link></li>
          ))}
        </ul>
      )}
      {ev && (
        <section id="kiosks" className="card scroll-mt-24 space-y-4 p-5" aria-labelledby="k-h">
          <h2 id="k-h" className="font-extrabold">{ev.title}</h2>
          {kiosks.length === 0 ? <p className="text-muted">No kiosks yet.</p> : (
            <ul className="divide-y divide-line">
              {kiosks.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span><strong>{k.label}</strong> {k.venue_approved ? <span className="chip">Venue approved</span> : <span className="chip bg-warn-soft">Not approved by venue</span>}
                    <span className="block text-sm text-muted">{[yes(k.allows_sampling, "sampling"), yes(k.allows_selling, "selling"), yes(k.has_power, "electricity")].filter(Boolean).join(", ") || "display and demo only"}
                      {k.business_name ? ` · given to ${k.business_name}` : " · free"}</span></span>
                  {!k.application_id && (
                    <form action={removeKiosk}><input type="hidden" name="event_id" value={ev.id} /><input type="hidden" name="kiosk_id" value={k.id} /><button className="btn btn-ghost btn-sm">Remove</button></form>
                  )}
                </li>
              ))}
            </ul>
          )}
          <form action={saveKiosk} className="space-y-3 rounded-xl bg-bg-soft p-4">
            <input type="hidden" name="event_id" value={ev.id} />
            <h3 className="font-bold">Add a kiosk (or update one with the same name)</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label" htmlFor="label">Kiosk name</label><input id="label" name="label" required maxLength={40} className="input" placeholder="Booth 3" /></div>
              <div><label className="label" htmlFor="map_url">Floor map link (optional)</label><input id="map_url" name="map_url" type="url" maxLength={500} className="input" placeholder="https://" /></div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {([["venue_approved", "The venue approved this kiosk"], ["sampling", "Free samples allowed"], ["selling", "Selling allowed"], ["power", "Has electricity"]] as const).map(([n, l]) => (
                <label key={n} className="flex min-h-[44px] items-center gap-3"><input type="checkbox" name={n} className="h-5 w-5" defaultChecked={n === "venue_approved"} />{l}</label>
              ))}
            </div>
            <button className="btn btn-primary">Save kiosk</button>
          </form>
        </section>
      )}
    </div>
  );
}
