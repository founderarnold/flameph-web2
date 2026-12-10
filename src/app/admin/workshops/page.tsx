import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { ScrollIntoView } from "@/components/ScrollIntoView";
import { getSettings } from "@/lib/settings";
import { notifyCity, openSession } from "./actions";
import { PILOT_REGIONS, PROGRAM_KEY, PROGRAM_NAME, SESSION_LABEL, pilotCity, pilotSettings, workshopError } from "@/lib/workshops";

type Demand = {
  city_code: string; city: string; province: string | null; region_code: string; signups: number; am: number; pm: number; either: number;
  confirmed: number; waitlisted: number; needing_seat: number; upcoming_sessions: number; flagged: boolean;
  last_notice_kind: string | null; last_notice_at: string | null; auto_sent: boolean;
};
type Session = { id: string; slug: string | null; title: string; starts_at: string; session: string | null; venue: string | null; capacity: number | null; city_code: string | null };

const NOTICE: Record<string, string> = { manual: "sent by hand", auto: "sent automatically (passed the review number)", session: "session opened" };
const dt = (s: string) => new Date(s).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });

/**
 * Admin > Workshop demand (Workshop Pilot, 0045). Admins see every pilot city; a chapter leader sees only the cities of
 * their own chapter. Verified sign-ups by AM / PM / Either, people still needing a seat, confirmed seats and waitlist,
 * then: send a notice by hand (from 15), or open a session. Nothing is ever published automatically.
 */
export default async function WorkshopDemand({ searchParams }: { searchParams: Promise<{ region?: string; city?: string; err?: string; sent?: string; opened?: string; notified?: string }> }) {
  const sp = await searchParams;
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const pilot = pilotSettings((await getSettings()).workshop_pilot);
  const region = PILOT_REGIONS.some((r) => r.code === sp.region) ? sp.region! : null;
  const [{ data: demandRows, error }, { data: sessionRows }] = await Promise.all([
    ctx.supabase.rpc("workshop_demand", { p_program: PROGRAM_KEY, p_region: region }),
    ctx.supabase.from("events").select("id, slug, title, starts_at, session, venue, capacity, city_code").eq("program_key", PROGRAM_KEY)
      .eq("status", "scheduled").gte("starts_at", new Date(Date.now() - 86400000).toISOString()).order("starts_at").limit(100),
  ]);
  const rows = (demandRows ?? []) as Demand[];
  const sessions = (sessionRows ?? []) as Session[];
  const tomorrow = new Date(Date.now() + 8 * 3600_000 + 86400000).toISOString().slice(0, 10);
  const noScope = ctx.onlyChapterLeader && rows.length === 0;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-primary">Workshop demand</h1>
        <p className="mt-1 text-muted">{pilot.program_name ?? PROGRAM_NAME}. {ctx.isAdmin ? "All pilot cities." : "The cities of your chapter."}</p>
      </div>
      {!pilot.enabled && <Notice tone="info">The pilot is off, so the public &quot;I want to attend&quot; form is hidden. {ctx.isAdmin ? <>Turn it on in <Link href="/admin/settings#workshop-pilot" className="underline">Settings</Link>.</> : "An admin turns it on."}</Notice>}
      <Notice tone="info">
        <strong>How it works:</strong> only verified members are counted (active account, confirmed email), once per city.
        From <strong>{pilot.manual_min}</strong> sign-ups you may send a notice by hand (once a week per city). When a city passes <strong>{pilot.review_threshold}</strong>,
        everyone signed up there is told automatically that a workshop is being planned, and the city is flagged here for review.
        A session is never opened automatically: you set the date, venue, AM or PM and seats. Opening one in a city with {pilot.review_threshold}+ sign-ups tells them at once.
      </Notice>
      {(sp.city || sp.sent) && <ScrollIntoView id={`city-${sp.city ?? sp.sent}`} />}
      {sp.err && <Notice tone="danger">{workshopError(sp.err)}</Notice>}
      {sp.sent && <Notice tone="ok">Notice is being sent to the members signed up in {pilotCity(sp.sent)?.label}.</Notice>}
      {sp.opened && <Notice tone="ok">Session opened and published{sp.notified === "1" ? "; members signed up there are being told" : ""}. <Link className="underline" href={`/workshops/${sp.opened}`}>View the public page</Link>.</Notice>}
      {noScope && <Notice>No city is linked to your chapter yet, or nobody there has signed up. An admin sets your chapter&apos;s city (or province) in Content &gt; Chapters.</Notice>}
      {error && <Notice tone="danger">Could not load the numbers. If the 0045 database update has not been applied yet, this page stays empty.</Notice>}

      <nav aria-label="Filter by region" className="flex flex-wrap gap-2">
        <Link href="/admin/workshops" aria-current={!region ? "page" : undefined} className={`btn min-h-11 text-sm ${!region ? "btn-primary" : "btn-outline"}`}>All</Link>
        {PILOT_REGIONS.map((r) => <Link key={r.code} href={`/admin/workshops?region=${r.code}`} aria-current={region === r.code ? "page" : undefined} className={`btn min-h-11 text-sm ${region === r.code ? "btn-primary" : "btn-outline"}`}>{r.label}</Link>)}
      </nav>

      {rows.length === 0 ? <p className="text-muted">No sign-ups yet.</p> : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {rows.map((d) => {
            const label = pilotCity(d.city_code)?.label ?? d.city;
            const canNotify = d.signups >= pilot.manual_min;
            return (
              <li key={d.city_code} id={`city-${d.city_code}`} className={`card scroll-mt-24 space-y-3 p-4 ${sp.city === d.city_code ? "ring-2 ring-flame" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="text-lg font-bold">{label}</h2>
                  {d.flagged && <span className="rounded-full bg-warn-soft px-3 py-1 text-sm font-bold text-warn">Ready for review ({pilot.review_threshold}+)</span>}
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[15px] sm:grid-cols-4">
                  <div><dt className="text-xs font-bold uppercase text-muted">Verified sign-ups</dt><dd className="text-xl font-extrabold">{d.signups}</dd></div>
                  <div><dt className="text-xs font-bold uppercase text-muted">Still need a seat</dt><dd className="text-xl font-extrabold">{d.needing_seat}</dd></div>
                  <div><dt className="text-xs font-bold uppercase text-muted">Confirmed seats</dt><dd className="text-xl font-extrabold">{d.confirmed}</dd></div>
                  <div><dt className="text-xs font-bold uppercase text-muted">Waitlist</dt><dd className="text-xl font-extrabold">{d.waitlisted}</dd></div>
                </dl>
                <p className="text-sm text-muted">Prefers AM {d.am} · PM {d.pm} · Either {d.either} · Upcoming sessions {d.upcoming_sessions}
                  {d.last_notice_at && ` · Last notice ${dt(d.last_notice_at)} (${NOTICE[d.last_notice_kind ?? ""] ?? d.last_notice_kind})`}</p>
                <div className="flex flex-wrap gap-2">
                  <form action={notifyCity}>
                    <input type="hidden" name="city" value={d.city_code} />
                    <button className="btn btn-outline min-h-11" disabled={!canNotify || !pilot.enabled} aria-describedby={`nb-${d.city_code}`}>Notify signed-up members</button>
                    <span id={`nb-${d.city_code}`} className="sr-only">{canNotify ? "Sends a notice to everyone signed up in this city." : `Available from ${pilot.manual_min} sign-ups.`}</span>
                  </form>
                  {!canNotify && <span className="self-center text-sm text-muted">Notify opens at {pilot.manual_min} sign-ups ({pilot.manual_min - d.signups} more).</span>}
                </div>
                <details>
                  <summary className="btn btn-primary min-h-11 w-fit cursor-pointer list-none">Open a session here</summary>
                  <form action={openSession} className="mt-3 space-y-3 rounded-xl border border-line p-3">
                    <input type="hidden" name="city" value={d.city_code} />
                    <div><label className="label" htmlFor={`t-${d.city_code}`}>Title</label><input id={`t-${d.city_code}`} name="title" required maxLength={160} defaultValue={`Sugpuin ang Kahirapan Workshop: ${pilotCity(d.city_code)?.name ?? d.city}`} className="input" /></div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div><label className="label" htmlFor={`d-${d.city_code}`}>Date</label><input id={`d-${d.city_code}`} name="date" type="date" min={tomorrow} required className="input" /></div>
                      <div><label className="label" htmlFor={`s-${d.city_code}`}>Starts</label><input id={`s-${d.city_code}`} name="start" type="time" required defaultValue="09:00" className="input" /></div>
                      <div><label className="label" htmlFor={`e-${d.city_code}`}>Ends</label><input id={`e-${d.city_code}`} name="end" type="time" defaultValue="12:00" className="input" /></div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div><label className="label" htmlFor={`p-${d.city_code}`}>Session</label><select id={`p-${d.city_code}`} name="session" required className="input" defaultValue={d.pm > d.am ? "pm" : "am"}>{Object.entries(SESSION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                      <div><label className="label" htmlFor={`c-${d.city_code}`}>Seats</label><input id={`c-${d.city_code}`} name="capacity" type="number" min={1} max={5000} required defaultValue={Math.max(20, d.needing_seat)} className="input" /></div>
                      <div><label className="label" htmlFor={`v-${d.city_code}`}>Venue</label><input id={`v-${d.city_code}`} name="venue" required maxLength={200} placeholder="Confirmed venue and address" className="input" /></div>
                    </div>
                    <div><label className="label" htmlFor={`x-${d.city_code}`}>Details <span className="font-normal text-muted">(optional)</span></label><textarea id={`x-${d.city_code}`} name="description" rows={3} maxLength={4000} className="input" placeholder="Program, speakers, partner LGU, what to bring" /></div>
                    {d.signups >= pilot.review_threshold
                      ? <p className="text-sm font-semibold text-ok">This city has {pilot.review_threshold}+ sign-ups: everyone signed up here is told as soon as you open the session.</p>
                      : canNotify
                        ? <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" name="notify" defaultChecked className="h-5 w-5" /> Tell the {d.signups} members signed up here</label>
                        : <p className="text-sm text-muted">Under {pilot.manual_min} sign-ups: the session is published, but no notice is sent.</p>}
                    <p className="text-sm text-muted">Confirm the date, venue and seats with the host before opening. The session is published on /workshops right away.</p>
                    <button className="btn btn-primary" disabled={!pilot.enabled}>Open and publish the session</button>
                  </form>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      <section>
        <h2 className="text-xl font-extrabold">Upcoming sessions</h2>
        {sessions.length === 0 ? <p className="mt-2 text-muted">None yet.</p> : (
          <ul className="mt-2 divide-y divide-line rounded-2xl border border-line">
            {sessions.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <span><span className="font-semibold">{e.title}</span><span className="block text-sm text-muted">{dt(e.starts_at)} · {SESSION_LABEL[e.session ?? ""] ?? ""} · {e.venue} · {pilotCity(e.city_code)?.label} · {e.capacity ?? "no limit"} seats</span></span>
                <span className="flex gap-3 text-sm">{e.slug && <Link className="font-semibold text-mph underline" href={`/workshops/${e.slug}`}>Public page</Link>}<Link className="font-semibold text-mph underline" href={`/admin/content/events/${e.id}`}>Edit</Link></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
