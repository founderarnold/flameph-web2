import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHero, Section } from "@/components/ui";
import { EventSeat, type SeatResult } from "@/components/EventSeat";
import { list, type EventRow } from "@/lib/content";
import { seatView } from "@/lib/event-seats-server";
import { meta } from "@/lib/meta";
import { SESSION_LABEL } from "@/lib/workshops";

// One workshop or training session (0045): date, AM / PM, venue, seats and the register / waitlist button.
// Same events rows the admin Events editor and Admin > Workshop demand create; published sessions only.

const find = async (slug: string) =>
  (await list<EventRow & { published: boolean }>({ table: "events", filters: { slug, type: ["workshop", "training"] }, limit: 1 }))[0] ?? null;

const when = (e: EventRow) => {
  const opts = { timeZone: "Asia/Manila", dateStyle: "full", timeStyle: "short" } as const;
  const start = new Date(e.starts_at).toLocaleString("en-PH", opts);
  const end = e.ends_at ? new Date(e.ends_at).toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", timeStyle: "short" }) : null;
  return end ? `${start} to ${end}` : start;
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const e = await find((await params).slug);
  return e ? meta(e.title, `${when(e)} · ${[e.venue, e.city, e.province].filter(Boolean).join(", ")}`, `/workshops/${(await params).slug}`) : {};
}

export default async function SessionPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SeatResult> }) {
  const { slug } = await params;
  const result = await searchParams;
  const e = await find(slug);
  if (!e || e.status === "draft") notFound();
  const open = e.status === "scheduled" && new Date(e.ends_at ?? e.starts_at).getTime() >= Date.now();
  const view = await seatView(open && e.registration_open ? [e.id] : []);
  const path = `/workshops/${slug}`;
  const place = [e.venue, e.city, e.province].filter(Boolean).join(", ");
  return (
    <>
      <PageHero status="live" fil="FLAME PH workshop" title={e.title} path={path} intro={`${when(e)}${place ? ` · ${place}` : ""}`} />
      <Section>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <dl className="card grid gap-3 p-5 sm:grid-cols-2">
              <div><dt className="text-sm font-bold uppercase text-muted">When</dt><dd className="mt-1">{when(e)}</dd></div>
              {e.session && <div><dt className="text-sm font-bold uppercase text-muted">Session</dt><dd className="mt-1">{SESSION_LABEL[e.session] ?? e.session}</dd></div>}
              {place && <div><dt className="text-sm font-bold uppercase text-muted">Where</dt><dd className="mt-1">{place}</dd></div>}
              {e.capacity != null && <div><dt className="text-sm font-bold uppercase text-muted">Seats</dt><dd className="mt-1">{e.capacity}</dd></div>}
            </dl>
            {e.description && <p className="whitespace-pre-line text-[15px] leading-7">{e.description}</p>}
            <p className="text-sm text-muted">Free for participants. Bring a notebook; a phone helps for the AI tools part but is not required.</p>
          </div>
          <div id={`event-${e.id}`} className="card h-fit scroll-mt-24 p-5">
            <h2 className="text-lg font-extrabold">{open ? "Register" : e.status === "completed" ? "This workshop is done" : "Registration closed"}</h2>
            {open && e.registration_open
              ? <EventSeat event={e} path={path} view={view} result={result} />
              : <p className="mt-2 text-muted">See other dates on the <Link href="/workshops" className="font-semibold text-primary underline">Workshops</Link> page.</p>}
          </div>
        </div>
        <p className="mt-8"><Link href="/workshops" className="font-semibold text-primary underline">← All workshops</Link></p>
      </Section>
    </>
  );
}
