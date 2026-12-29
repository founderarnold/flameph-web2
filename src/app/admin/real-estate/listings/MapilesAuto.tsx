import { MapilesUpdate } from "@/components/real-estate/MapilesUpdate";
import { TickAll } from "@/components/real-estate/TickAll";
import { SubmitButton } from "@/components/SubmitButton";
import type { Auto } from "@/lib/mapiles-sync";
import { copyAllowed, dayText, type Partner } from "@/lib/properties";
import { MAPILES_CODE } from "@/lib/real-estate-links";
import { RE_PARTNER } from "@/lib/real-estate-partner";
import { saveDevelopers, switchAuto, updateStep } from "./auto-actions";

const n = (x: number) => x.toLocaleString("en-PH");
const when = (iso: string) => new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** The one place where flameph.org is told to follow mapiles.ai: on, off, update now, and which developers may show pre-selling homes. */
export function MapilesAuto({ auto, partner, developers, start }: { auto: Auto; partner: Partner; developers: { name: string; count: number; on: boolean }[]; start: boolean }) {
  const waiting = developers.filter((d) => !d.on).reduce((t, d) => t + d.count, 0);
  return (
    <section id="mapiles" aria-labelledby="mapiles-title" className={`card scroll-mt-24 border-2 p-4 sm:p-5 ${auto.on ? "border-ok/40" : "border-primary/40"}`} data-mapiles-auto={auto.on ? "on" : "off"}>
      <h2 id="mapiles-title" className="text-xl font-extrabold text-primary">Automatic posting from mapiles.ai</h2>
      {auto.on ? (
        <>
          <p className="mt-1"><b className="text-ok">On.</b> Every morning at about 5:30 new properties are posted, changed ones are updated, and sold ones are taken down.</p>
          {auto.last && <p className="mt-1 text-[15px] text-muted" data-last>Last update {when(auto.last.at)}: {n(auto.last.total)} on mapiles.ai, {n(auto.last.added)} new, {n(auto.last.changed)} changed, {n(auto.last.closed)} no longer available{auto.last.failed ? `, ${n(auto.last.failed)} could not be read` : ""}.</p>}
          <div className="mt-3"><MapilesUpdate step={updateStep} start={start} /></div>
          {developers.length > 0 && (
            <details className="mt-4 rounded-xl border border-line px-4" open={waiting > 0} data-developers>
              <summary className="flex min-h-12 cursor-pointer items-center font-bold text-primary">Pre-selling homes{waiting > 0 ? `: ${n(waiting)} wait for a License to Sell` : ": all posted"}</summary>
              <p className="text-[15px]">A pre-selling project may be advertised only when its developer has a License to Sell. mapiles.ai does not show it, so ask Mapiles. Tick a developer once Mapiles confirms, and its homes are posted. Untick one to take them down again.</p>
              <form action={saveDevelopers} className="mt-3 space-y-3 pb-4">
                <TickAll name="developer" label="Tick or untick all" />
                <ul className="grid max-h-96 gap-x-4 overflow-y-auto rounded-xl bg-bg-soft p-3 sm:grid-cols-2">{developers.map((d) => <li key={d.name}><label className="flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" name="developer" value={d.name} defaultChecked={d.on} className="h-5 w-5 shrink-0" /><span className="min-w-0 [overflow-wrap:anywhere]">{d.name} <span className="text-muted">({n(d.count)})</span></span></label></li>)}</ul>
                <label className="flex min-h-11 items-start gap-3"><input type="checkbox" name="license" value="yes" className="mt-0.5 h-5 w-5 shrink-0" /><span>Mapiles confirmed that every developer I ticked has a License to Sell.</span></label>
                <SubmitButton className="btn btn-primary min-h-12 w-full sm:w-auto">Save and update now</SubmitButton>
              </form>
            </details>
          )}
          <details className="mt-2"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-muted underline">Turn automatic posting off</summary>
            <form action={switchAuto}><p className="text-[15px]">Properties already on the website stay there, but they no longer update.{auto.on_date ? ` Allowed by ${auto.on_by}, ${dayText(auto.on_date)}.` : ""}</p><SubmitButton name="switch" value="off" className="btn btn-outline mt-2 min-h-12">Turn it off</SubmitButton></form></details>
        </>
      ) : (
        <form action={switchAuto} className="mt-1 space-y-4">
          <p>One button brings in the whole property list of mapiles.ai, with photos, and keeps it the same every day. You no longer paste links one by one.</p>
          <label className="flex min-h-11 items-start gap-3"><input type="checkbox" name="allowed" value="yes" required className="mt-0.5 h-5 w-5 shrink-0" /><span>{RE_PARTNER} allows FLAME PH to show all its mapiles.ai properties and photos, and to update them automatically.</span></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="label block">Who at Mapiles allowed it<input name="allowed_by" required minLength={3} maxLength={120} defaultValue={copyAllowed(partner) ? partner.copy_by : auto.on_by} className="input mt-1 min-h-12 w-full text-base font-normal" /></label>
            <label className="label block">Mapiles agent code for these properties<input name="agent" inputMode="numeric" maxLength={2000} defaultValue={auto.agent || MAPILES_CODE} className="input mt-1 min-h-12 w-full text-base font-normal" /></label>
          </div>
          <SubmitButton name="switch" value="on" pendingText="Turning on…" className="btn btn-primary min-h-12 w-full sm:w-auto">Turn on and get all properties</SubmitButton>
        </form>
      )}
    </section>
  );
}
