import Link from "next/link";
import { notFound } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { updateSession } from "../../actions";
import { SESSION_LABEL, eventPlace, pilotCity, seatsLeft, sessionWhen, workshopError } from "@/lib/workshops";

// Admin > Workshop demand > one session (Phase 4, 0048). For the coordinators of its city: seats, open offers and the
// waitlist in order (names only, no contact details), then change the date, AM / PM, venue or seats, or cancel.
// The database checks the area; every change is recorded once and everyone registered is told.

type Person = { place: number | null; full_name: string; status: string; since: string; offer_expires_at: string | null; ended_reason: string | null };
const STATUS: Record<string, string> = { confirmed: "Confirmed seat", offered: "Seat offered, waiting for an answer", waitlisted: "Waitlist", cancelled: "Ended" };
const ENDED: Record<string, string> = { member: "cancelled by the member", declined: "declined the offer", expired: "offer ran out", seated_elsewhere: "took a seat in another session" };
const dt = (s: string) => new Date(s).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
const ymd = (s: string) => new Date(new Date(s).getTime() + 8 * 3600_000).toISOString().slice(0, 10);
const hm = (s: string | null) => (s ? new Date(new Date(s).getTime() + 8 * 3600_000).toISOString().slice(11, 16) : "");

export default async function SessionSeats({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; updated?: string; cancelled?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const [{ data: people, error }, { data: ev }] = await Promise.all([
    ctx.supabase.rpc("workshop_session_people", { p_event: id }),
    ctx.db.from("events").select("id, slug, title, starts_at, ends_at, venue, city, province, city_code, session, capacity, status, schedule_version, rescheduled_at").eq("id", id).maybeSingle(),
  ]);
  if (!ev) notFound();
  if (error) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-extrabold text-primary">{ev.title}</h1>
        <Notice tone="danger">{/not_allowed/.test(error.message) ? "This session is outside your area." : "Could not load the seats. If the 0048 database update has not been applied yet, this page stays empty."}</Notice>
        <Link href="/admin/workshops" className="underline">← Workshop demand</Link>
      </div>
    );
  }
  const list = (people ?? []) as Person[];
  const n = (st: string) => list.filter((p) => p.status === st).length;
  const counts = { confirmed: n("confirmed"), offered: n("offered") };
  const left = seatsLeft(ev.capacity, counts);
  const live = ev.status === "scheduled";
  return (
    <div className="space-y-5">
      <p><Link href={`/admin/workshops${ev.city_code ? `?city=${ev.city_code}#city-${ev.city_code}` : ""}`} className="font-semibold text-mph underline">← Workshop demand</Link></p>
      <div>
        <h1 className="text-2xl font-extrabold text-primary">{ev.title}</h1>
        <p className="mt-1 text-muted">{sessionWhen(ev.starts_at, ev.ends_at)} · {SESSION_LABEL[ev.session ?? ""] ?? ""} · {eventPlace(ev) || pilotCity(ev.city_code)?.label}</p>
        {ev.status === "cancelled" && <p className="mt-1 font-bold text-warn">Cancelled</p>}
        {(ev.schedule_version ?? 0) > 0 && ev.rescheduled_at && <p className="mt-1 text-sm text-muted">Last changed {dt(ev.rescheduled_at)} (change {ev.schedule_version}). The public page, calendar file and reminders show the latest details.</p>}
      </div>
      {sp.err && <Notice tone="danger">{workshopError(sp.err)}</Notice>}
      {sp.updated && <Notice tone="ok">Saved. Everyone holding a seat, an offer or a waitlist place is being told the new details; reminders follow the new date. New seats are offered to the waitlist in order.</Notice>}
      {sp.cancelled && <Notice tone="ok">Session cancelled. Everyone registered is being told.</Notice>}

      <section aria-labelledby="seat-h" className="card p-4">
        <h2 id="seat-h" className="font-bold">Seats</h2>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-5">
          <div><dt className="text-xs font-bold uppercase text-muted">Seats</dt><dd className="text-2xl font-extrabold">{ev.capacity ?? "No limit"}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-muted">Confirmed</dt><dd className="text-2xl font-extrabold">{counts.confirmed}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-muted">Offers open</dt><dd className="text-2xl font-extrabold">{counts.offered}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-muted">Waitlist</dt><dd className="text-2xl font-extrabold">{n("waitlisted")}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-muted">Free now</dt><dd className="text-2xl font-extrabold">{left ?? "-"}</dd></div>
        </dl>
        <p className="mt-2 text-sm text-muted">When a seat frees up, the next person in line who is still in good standing is offered it and has a set time to answer (Settings: hours to confirm). Declined, ran-out and cancelled offers move to the next person automatically. QR check-in is off for now (later phase).</p>
      </section>

      <section aria-labelledby="people-h">
        <h2 id="people-h" className="text-xl font-extrabold">People</h2>
        <p className="text-sm text-muted">Names only. Contact details stay private; members get every notice from FLAME PH directly.</p>
        {list.length === 0 ? <p className="mt-2 text-muted">Nobody yet.</p> : (
          <div className="mt-2 overflow-x-auto rounded-2xl border border-line">
            <table className="w-full text-left text-[15px]">
              <thead className="bg-surface text-xs font-bold uppercase text-muted"><tr><th className="w-12 px-3 py-2">Place</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Status</th></tr></thead>
              <tbody className="divide-y divide-line">
                {list.map((p, i) => (
                  <tr key={i} className={p.status === "cancelled" ? "text-muted" : ""}>
                    <td className="px-3 py-2">{p.place ?? ""}</td>
                    <td className="px-3 py-2 font-semibold">{p.full_name}</td>
                    <td className="px-3 py-2">{STATUS[p.status] ?? p.status}{p.status === "offered" && p.offer_expires_at ? ` (until ${dt(p.offer_expires_at)})` : ""}{p.ended_reason ? `: ${ENDED[p.ended_reason] ?? p.ended_reason}` : ""}<span className="block text-sm text-muted">Since {dt(p.since)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {live && (
        <section aria-labelledby="change-h" className="card space-y-3 p-4">
          <h2 id="change-h" className="font-bold">Change this session</h2>
          <form action={updateSession} className="space-y-3">
            <input type="hidden" name="event" value={ev.id} />
            <div className="grid gap-3 sm:grid-cols-3">
              <div><label className="label" htmlFor="d">Date</label><input id="d" name="date" type="date" required defaultValue={ymd(ev.starts_at)} className="input" /></div>
              <div><label className="label" htmlFor="s">Starts</label><input id="s" name="start" type="time" required defaultValue={hm(ev.starts_at)} className="input" /></div>
              <div><label className="label" htmlFor="e">Ends</label><input id="e" name="end" type="time" defaultValue={hm(ev.ends_at)} className="input" /></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><label className="label" htmlFor="p">Session</label><select id="p" name="session" required defaultValue={ev.session ?? "am"} className="input">{Object.entries(SESSION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div><label className="label" htmlFor="c">Seats</label><input id="c" name="capacity" type="number" min={Math.max(1, counts.confirmed + counts.offered)} max={5000} required defaultValue={ev.capacity ?? 20} className="input" /></div>
              <div><label className="label" htmlFor="v">Venue</label><input id="v" name="venue" required maxLength={200} defaultValue={ev.venue ?? ""} className="input" /></div>
            </div>
            <p className="text-sm text-muted">Confirm a new date or venue with the host first. Everyone registered is told what changed; the page, calendar file and reminders update together. Seats cannot go below the {counts.confirmed + counts.offered} already given or offered.</p>
            <button className="btn btn-primary">Save changes and tell everyone</button>
          </form>
          <details>
            <summary className="btn btn-outline min-h-11 w-fit cursor-pointer list-none">Cancel this session</summary>
            <form action={updateSession} className="mt-3 space-y-2 rounded-xl border border-line p-3">
              <input type="hidden" name="event" value={ev.id} /><input type="hidden" name="cancel" value="yes" />
              <p className="text-sm">Everyone with a seat, an offer or a waitlist place is told it is cancelled. This cannot be undone here.</p>
              <button className="btn btn-outline min-h-11 border-warn text-warn">Yes, cancel the session</button>
            </form>
          </details>
        </section>
      )}
      {ev.slug && <p><Link href={`/workshops/${ev.slug}`} className="font-semibold text-mph underline">Public page</Link></p>}
      <p><Link href={`/admin/sponsors/kiosks?event=${ev.id}#kiosks`} className="font-semibold text-mph underline">Sponsor kiosks for this session</Link></p>
    </div>
  );
}
