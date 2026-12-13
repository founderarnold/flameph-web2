import Link from "next/link";
import { EmptyState } from "./ui";
import { EventSeat, type SeatResult } from "./EventSeat";
import { mediaUrl, type EventRow } from "@/lib/content";
import { seatView } from "@/lib/event-seats-server";

const dt = (s: string) => new Date(s).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "full", timeStyle: "short" });

/**
 * Upcoming and past events. Registering needs a FLAME PH account (0045): visitors sign up first and come back to this
 * page (path) with registration ready to finish; members get a seat, or a waitlist place when the event is full.
 */
export async function EventList({ upcoming, past, emptyCta, path, result }: {
  upcoming: EventRow[]; past: EventRow[]; emptyCta: { href: string; label: string };
  /** This page's address, where sign-up and the seat buttons bring the member back. */
  path: string;
  /** The page's search params: ?register= after sign-up, ?ev=&seat= or &err= after a seat action. */
  result?: SeatResult;
}) {
  const view = await seatView(upcoming.filter((e) => e.registration_open).map((e) => e.id));
  return (
    <div className="space-y-10">
      <div>
        <h2 className="text-2xl font-extrabold">Upcoming</h2>
        <div className="mt-4 space-y-4">
          {upcoming.length === 0 ? (
            <EmptyState title="No upcoming events yet." text="Request a free workshop for your barangay or LGU." cta={emptyCta} />
          ) : (
            upcoming.map((e) => (
              <article key={e.id} id={`event-${e.id}`} className="card scroll-mt-24 p-5">
                <p className="text-sm font-bold uppercase text-flame-strong">{e.type}</p>
                <h3 className="mt-1 text-xl font-bold">{e.slug && (e.type === "workshop" || e.type === "training") ? <Link href={`/workshops/${e.slug}`} className="hover:underline">{e.title}</Link> : e.title}</h3>
                <p className="mt-1 text-muted">{dt(e.starts_at)}</p>
                <p className="text-muted">{[e.venue, e.city, e.province].filter(Boolean).join(", ") || (e.online_url ? "Online" : "")}</p>
                {e.description && <p className="mt-3 whitespace-pre-line">{e.description}</p>}
                {e.registration_open && <EventSeat event={e} path={path} view={view} result={result} />}
              </article>
            ))
          )}
        </div>
      </div>
      {past.length > 0 && (
        <div>
          <h2 className="text-2xl font-extrabold">Past events</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {past.map((e) => (
              <article key={e.id} className="card overflow-hidden">
                {e.photos?.[0] && (
                  // Real photos uploaded by admins only.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={mediaUrl(e.photos[0])!} alt={`Photo from ${e.title}`} loading="lazy" className="aspect-video w-full object-cover" />
                )}
                <div className="p-5">
                  <h3 className="text-lg font-bold">{e.title}</h3>
                  <p className="text-sm text-muted">{new Date(e.starts_at).toLocaleDateString("en-PH", { dateStyle: "long", timeZone: "Asia/Manila" })}{e.city ? ` · ${e.city}` : ""}</p>
                  {e.attendance_actual != null && <p className="mt-1 text-sm font-semibold">Recorded attendance: {e.attendance_actual}</p>}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
