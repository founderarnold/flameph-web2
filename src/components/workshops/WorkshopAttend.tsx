import Link from "next/link";
import { Notice, Section } from "@/components/ui";
import { PilotCityPicker } from "./PilotCityPicker";
import { ScrollIntoView } from "@/components/ScrollIntoView";
import { saveInterest, withdrawInterest } from "@/app/workshops/actions";
import { getSettings } from "@/lib/settings";
import { shellSession } from "@/lib/member-shell-data";
import { createPublicClient } from "@/lib/supabase/server";
import { countLine, pilotCity, pilotSettings, PILOT_CITIES, PILOT_REGIONS, PROGRAM_KEY, PROGRAM_NAME, SESSION_PREFS, workshopError } from "@/lib/workshops";

type Count = { city_code: string; city: string; province: string | null; region_code: string; signups: number };
type Mine = { city_code: string; session_pref: keyof typeof SESSION_PREFS; preferred_date: string | null; venue_pref: string | null };

/**
 * "I want to attend" and the public count per city (Workshop Pilot, 0045). Sits next to the existing workshop list and
 * host request form on /workshops; renders nothing while the pilot is off (Admin > Settings).
 */
export async function WorkshopAttend({ sp }: { sp: { attend?: string; err?: string; region?: string } }) {
  const pilot = pilotSettings((await getSettings()).workshop_pilot);
  if (!pilot.enabled) return null;
  const region = PILOT_REGIONS.some((r) => r.code === sp.region) ? sp.region! : null;
  const pub = createPublicClient();
  const [{ user, supabase }, countsRes] = await Promise.all([
    shellSession(),
    pub ? pub.rpc("workshop_counts", { p_program: PROGRAM_KEY, p_region: region }) : Promise.resolve({ data: null }),
  ]);
  const counts = ((countsRes.data ?? []) as Count[]);
  const { data: mineRows } = user && supabase
    ? await supabase.from("workshop_interest").select("city_code, session_pref, preferred_date, venue_pref").eq("program_key", PROGRAM_KEY).is("withdrawn_at", null).order("created_at")
    : { data: null };
  const mine = (mineRows ?? []) as Mine[];
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const back = encodeURIComponent("/workshops#attend");
  return (
    <Section id="attend" className="scroll-mt-16" fil="Gusto kong dumalo" title="I want to attend" intro={`${pilot.program_name ?? PROGRAM_NAME}. Free for participants.`}>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="card space-y-4 p-5">
          {sp.attend && <ScrollIntoView id="attend" />}
          <p className="text-[15px] leading-6">Tell us your city or town. When enough people in one place sign up, our team plans a session there and tells you first. <strong>This is not a seat reservation.</strong> You confirm a seat once a date and venue are set.</p>
          <p className="text-sm text-muted">Pilot areas: every city and municipality in NCR, CALABARZON and Central Luzon.</p>
          {sp.attend === "saved" && <Notice tone="ok">You&apos;ve registered your interest. No seat is reserved yet. We&apos;ll tell you when a session opens in your area.</Notice>}
          {sp.attend === "removed" && <Notice tone="ok">Removed. You won&apos;t get updates for that city anymore.</Notice>}
          {sp.attend === "error" && <Notice tone="danger">{workshopError(sp.err)}</Notice>}
          {!user ? (
            <div className="space-y-3">
              <p className="font-semibold">A free FLAME PH account is needed, so each person is counted once.</p>
              <div className="flex flex-wrap gap-3">
                <Link href={`/join?next=${back}`} className="btn btn-flame rounded-full">Sign up free and say I want to attend</Link>
                <Link href={`/login?next=${back}`} className="btn btn-outline rounded-full">Log in</Link>
              </div>
            </div>
          ) : (
            <>
              {mine.length > 0 && (
                <div>
                  <h3 className="font-bold">You signed up for updates in</h3>
                  <ul className="mt-2 space-y-2">
                    {mine.map((m) => (
                      <li key={m.city_code} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bg-soft px-3 py-2">
                        <span><span className="font-semibold">{pilotCity(m.city_code)?.label ?? m.city_code}</span><span className="block text-sm text-muted">{SESSION_PREFS[m.session_pref]}{m.preferred_date ? ` · prefers ${new Date(m.preferred_date).toLocaleDateString("en-PH", { dateStyle: "medium" })}` : ""}{m.venue_pref ? ` · ${m.venue_pref}` : ""}</span></span>
                        <form action={withdrawInterest}><input type="hidden" name="city" value={m.city_code} /><button className="btn btn-ghost min-h-11 text-sm underline">Remove</button></form>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {mine.length < 3 ? (
                <form action={saveInterest} className="space-y-4">
                  <PilotCityPicker cities={PILOT_CITIES} regions={PILOT_REGIONS} />
                  <fieldset>
                    <legend className="label">Which session suits you? <span className="text-flame-strong" aria-hidden>*</span></legend>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(SESSION_PREFS).map(([k, label], i) => (
                        <label key={k} className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-3"><input type="radio" name="session" value={k} required defaultChecked={i === 2} />{label}</label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div><label htmlFor="wk-date" className="label">Preferred date <span className="font-normal text-muted">(optional)</span></label><input id="wk-date" name="date" type="date" min={today} className="input" /></div>
                    <div><label htmlFor="wk-venue" className="label">Preferred venue <span className="font-normal text-muted">(optional)</span></label><input id="wk-venue" name="venue" maxLength={200} placeholder="e.g. Barangay hall, city hall" className="input" /></div>
                  </div>
                  <p className="text-sm text-muted">Same city again? Your new choices replace the old ones. You can sign up for up to 3 cities or towns.</p>
                  <button className="btn btn-flame rounded-full">I want to attend</button>
                </form>
              ) : <p className="text-sm text-muted">You&apos;ve signed up for 3 places, the most allowed. Remove one to choose another.</p>}
            </>
          )}
        </div>
        <div id="counts" className="scroll-mt-24">
          <h3 className="text-lg font-extrabold">Sign-ups per city</h3>
          <nav aria-label="Filter by region" className="mt-2 flex flex-wrap gap-2">
            <Link href="/workshops#counts" aria-current={!region ? "page" : undefined} className={`btn min-h-11 rounded-full text-sm ${!region ? "btn-primary" : "btn-outline"}`}>All pilot areas</Link>
            {PILOT_REGIONS.map((r) => (
              <Link key={r.code} href={`/workshops?region=${r.code}#counts`} aria-current={region === r.code ? "page" : undefined} className={`btn min-h-11 rounded-full text-sm ${region === r.code ? "btn-primary" : "btn-outline"}`}>{r.label}</Link>
            ))}
          </nav>
          {counts.length === 0 ? (
            <p className="mt-4 text-muted">No sign-ups here yet. Be the first in your city or town.</p>
          ) : (
            <ul className="mt-4 divide-y divide-line rounded-2xl border border-line">
              {counts.map((c) => (
                <li key={c.city_code} className="px-4 py-3 text-[15px]">{countLine(pilotCity(c.city_code)?.label ?? c.city, c.signups)}</li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm text-muted">Counts include verified FLAME PH members only (confirmed email, account in good standing), one per person per city. They are not seat counts. No names or contact details are shown.</p>
        </div>
      </div>
    </Section>
  );
}
