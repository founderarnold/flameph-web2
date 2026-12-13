import Link from "next/link";
import { InvolvedTemplate } from "@/components/InvolvedTemplate";
import { Notice, Section } from "@/components/ui";
import { getInvolved } from "@/content/involved";
import { meta } from "@/lib/meta";
import { getSettings } from "@/lib/settings";
import { sponsorFlags } from "@/lib/sponsor-flags";
import { getSession } from "@/lib/auth";
import { createPublicClient } from "@/lib/supabase/server";
import { PILOT_CITIES, pilotCity, sessionWhen } from "@/lib/workshops";
import { CONTRIBUTIONS, SPONSOR_MONEY_NOTICE, SPONSOR_TIERS, applyHref, sponsorError, statusLabel } from "@/lib/sponsors";
import { applySponsor } from "./actions";

const page = getInvolved("sponsor-event");
export const metadata = meta(page.title, page.description, "/get-involved/sponsor-event");

// Sponsor an Event. With the "Sponsor onboarding" switch OFF (Admin > Settings) this page is exactly what it was: the
// same intro, options and the same sponsorship form, at the same address. With it ON (Workshop Pilot Phase 5) the
// sponsor copy, the open event cards, the apply form (one event, or "notify me when an event opens in my area") and
// the sponsor's own applications are added below; the original form stays where it was for general inquiries.

type OpenEvent = { id: string; slug: string | null; type: string; title: string; starts_at: string; ends_at: string | null; session: string | null;
  venue: string | null; city: string | null; province: string | null; city_code: string | null; interested: number | null;
  confirmed_seats: number; capacity: number | null; kiosks_free: number | null };
type Mine = { id: string; kind: string; status: string; event_id: string | null; business_name: string; event_title: string | null; event_starts_at: string | null; city_code: string | null; offer_state: string | null; kiosk_label: string | null };
type Biz = { id: string; name: string; city: string | null; province: string | null; contact_phone: string | null; contact_email: string | null };
type SP = { event?: string; city?: string; area?: string; err?: string };

const TYPE_LABEL: Record<string, string> = { workshop: "Workshop", training: "Training", expo: "Expo", summit: "Summit", talk: "Talk" };
const place = (e: Pick<OpenEvent, "venue" | "city" | "province">) => [e.venue, e.city, e.province].filter(Boolean).join(", ");
const eventPage = (e: OpenEvent) => (e.slug && ["workshop", "training"].includes(e.type) ? `/workshops/${e.slug}` : null);

/** Best guess of the business's pilot city, for the "my area" form. */
function cityOf(b: Biz | undefined) {
  if (!b?.city) return null;
  const n = b.city.toLowerCase().replace(/^city of /, "").replace(/ city$/, "").trim();
  const p = (b.province ?? "").toLowerCase();
  return PILOT_CITIES.find((c) => c.name.toLowerCase().replace(/^city of /, "").replace(/ city$/, "").trim() === n && (!p || c.province.toLowerCase() === p || c.province === "Metro Manila"))?.code ?? null;
}

function Pitch() {
  return (
    <div className="card space-y-3 border-flame/40 p-5" id="sponsor-pilot">
      <h2 className="text-xl font-extrabold text-primary">Ipakilala ang negosyo mo. Suportahan ang mga negosyante sa inyong lugar.</h2>
      <p>Put your brand, products or services in front of people who can try them, ask questions, and buy from you. Your support helps keep FLAME PH entrepreneurship and AI workshops free for participants.</p>
      <ul className="space-y-2">
        <li><strong>Meet customers in person.</strong> Request a kiosk to demo a product, offer approved samples, or book consultations.</li>
        <li><strong>Stay visible after the event.</strong> Your agreed package can include a linked business profile and features on FLAME PH ecosystem websites, Facebook, and Negosyo TV on YouTube.</li>
        <li><strong>Make it easy to follow up.</strong> Send interested participants to your existing shop, catalog or inquiry page using a sponsor card or kiosk QR. See available views, clicks and scans in your recap.</li>
        <li><strong>Start with one city.</strong> Choose a local event or ask about a series. Cash and agreed in-kind support are both welcome.</li>
      </ul>
      <div className="flex flex-wrap gap-2 pt-1">
        <a href="#events" className="btn btn-primary">Find an event to sponsor</a>
        <a href={`?area=1#apply`} className="btn btn-outline">Notify me when an event opens in my area</a>
      </div>
    </div>
  );
}

function Tiers() {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {(Object.keys(SPONSOR_TIERS) as (keyof typeof SPONSOR_TIERS)[]).map((k) => (
        <div key={k} className="card p-4"><h3 className="font-extrabold">{SPONSOR_TIERS[k].label}</h3><p className="mt-1 text-[15px] text-muted">{SPONSOR_TIERS[k].text}</p></div>
      ))}
    </div>
  );
}

function EventCard({ e }: { e: OpenEvent }) {
  const city = pilotCity(e.city_code)?.label ?? [e.city, e.province].filter(Boolean).join(", ");
  const detail = eventPage(e);
  return (
    <li className="card flex flex-col p-5">
      <p className="text-sm font-bold uppercase text-flame-strong">{TYPE_LABEL[e.type] ?? e.type}</p>
      <h3 className="mt-1 text-lg font-extrabold">{e.title}</h3>
      <dl className="mt-3 space-y-2 text-[15px]">
        <div><dt className="sr-only">When</dt><dd>{sessionWhen(e.starts_at, e.ends_at)}</dd></div>
        {place(e) && <div><dt className="sr-only">Where</dt><dd>{place(e)}</dd></div>}
        <div className="flex flex-wrap gap-2 pt-1">
          {e.interested != null && <span className="chip"><span className="sr-only">Interested: </span>{e.interested} interested{city ? ` in ${city.split(",")[0]}` : ""}</span>}
          <span className="chip"><span className="sr-only">Confirmed: </span>{e.confirmed_seats} confirmed{e.capacity != null ? ` of ${e.capacity} seats` : ""}</span>
          {e.kiosks_free != null && <span className="chip">{e.kiosks_free === 0 ? "No kiosk free" : `${e.kiosks_free} kiosk${e.kiosks_free === 1 ? "" : "s"} available`}</span>}
        </div>
      </dl>
      <p className="mt-2 text-xs text-muted">&quot;Interested&quot; = verified members who asked to attend in this city (not a seat count). &quot;Confirmed&quot; = seats confirmed for this event.</p>
      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <Link href={applyHref({ event: e.id })} className="btn btn-primary btn-sm">Apply for this event</Link>
        {detail && <Link href={detail} className="btn btn-outline btn-sm">View event</Link>}
      </div>
    </li>
  );
}

function CityPicker({ value }: { value: string | null }) {
  const provinces = [...new Set(PILOT_CITIES.map((c) => c.province))].sort();
  return (
    <select id="city" name="city" required defaultValue={value ?? ""} className="input">
      <option value="" disabled>Choose your city or town</option>
      {provinces.map((p) => (
        <optgroup key={p} label={p}>{PILOT_CITIES.filter((c) => c.province === p).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</optgroup>
      ))}
    </select>
  );
}

function ApplyForm({ event, area, cityDefault, businesses, contact }: { event: OpenEvent | null; area: boolean; cityDefault: string | null; businesses: Biz[]; contact: { name: string; email: string; phone: string } }) {
  const b0 = businesses[0];
  return (
    <form action={applySponsor} className="card space-y-4 p-5">
      <input type="hidden" name="request_key" value={crypto.randomUUID()} />
      <input type="hidden" name="kind" value={area ? "area" : "event"} />
      {event && <input type="hidden" name="event_id" value={event.id} />}
      {area ? (
        <div><label className="label" htmlFor="city">City or town where you want to sponsor</label><CityPicker value={cityDefault} />
          <p className="mt-1 text-sm text-muted">We will tell you when an event opens there. This pilot covers NCR, CALABARZON and Central Luzon.</p></div>
      ) : event && (
        <div className="rounded-xl bg-bg-soft p-3"><p className="text-sm font-bold uppercase text-muted">Event</p><p className="font-bold">{event.title}</p><p className="text-[15px]">{sessionWhen(event.starts_at, event.ends_at)}{place(event) ? ` · ${place(event)}` : ""}</p></div>
      )}
      <div>
        <label className="label" htmlFor="business_id">Your business (from your saved listing)</label>
        <select id="business_id" name="business_id" required defaultValue={b0?.id} className="input">
          {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}{b.city ? ` · ${b.city}` : ""}</option>)}
        </select>
        <p className="mt-1 text-sm text-muted">We use the name, city and category already on your listing. To change them, edit your <Link href="/account/business" className="underline">business listing</Link>.</p>
      </div>
      <fieldset><legend className="label">Sponsor type</legend>
        <div className="grid gap-2">{(Object.keys(SPONSOR_TIERS) as (keyof typeof SPONSOR_TIERS)[]).map((k, i) => (
          <label key={k} className="flex items-start gap-3 rounded-xl border border-line p-3"><input type="radio" name="tier" value={k} defaultChecked={i === 0} className="mt-1 h-5 w-5" required /><span><strong>{SPONSOR_TIERS[k].label}</strong><span className="block text-sm text-muted">{SPONSOR_TIERS[k].text}</span></span></label>
        ))}</div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="promo_item">What you want to promote</label><input id="promo_item" name="promo_item" maxLength={200} className="input" placeholder="e.g. Cold brew coffee" /></div>
        <div><label className="label" htmlFor="promo_url">Link to it (optional)</label><input id="promo_url" name="promo_url" type="url" inputMode="url" maxLength={500} className="input" placeholder="https://" /></div>
      </div>
      <div>
        <label className="label" htmlFor="contribution">Your contribution</label>
        <select id="contribution" name="contribution" required className="input" defaultValue="in_kind">
          {(Object.keys(CONTRIBUTIONS) as (keyof typeof CONTRIBUTIONS)[]).map((k) => <option key={k} value={k}>{CONTRIBUTIONS[k]}</option>)}
        </select>
        <label className="label mt-3" htmlFor="contribution_note">What you can give (optional)</label>
        <textarea id="contribution_note" name="contribution_note" maxLength={1000} rows={3} className="input" placeholder="e.g. 200 cups of cold brew for participants, or an amount you have in mind" />
      </div>
      <fieldset><legend className="label">What you need at the event</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {([["needs_booth", "A kiosk or booth"], ["needs_sampling", "To give free samples"], ["needs_selling", "To sell on site"], ["needs_power", "Electricity"]] as const).map(([n, l]) => (
            <label key={n} className="flex min-h-[44px] items-center gap-3"><input type="checkbox" name={n} className="h-5 w-5" />{l}</label>
          ))}
        </div>
        <p className="mt-1 text-sm text-muted">Sampling and selling only where the venue allows it. Asking does not reserve a kiosk.</p>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-3"><legend className="label sm:col-span-3">Who we contact (only FLAME PH coordinators see this)</legend>
        <div><label className="label" htmlFor="contact_name">Name</label><input id="contact_name" name="contact_name" required minLength={2} maxLength={120} defaultValue={contact.name} className="input" autoComplete="name" /></div>
        <div><label className="label" htmlFor="contact_phone">Mobile</label><input id="contact_phone" name="contact_phone" maxLength={40} defaultValue={contact.phone} className="input" inputMode="tel" autoComplete="tel" /></div>
        <div><label className="label" htmlFor="contact_email">Email</label><input id="contact_email" name="contact_email" type="email" maxLength={200} defaultValue={contact.email} className="input" autoComplete="email" /></div>
      </fieldset>
      <p className="text-sm text-muted">{SPONSOR_MONEY_NOTICE} Before you accept anything you will see the exact contribution, kiosk details, placements with dates, and the reschedule and cancellation terms. Your logo is never shown publicly before final approval.</p>
      <button className="btn btn-primary btn-block sm:w-auto">{area ? "Notify me when an event opens here" : "Apply for this event"}</button>
    </form>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const flags = sponsorFlags((await getSettings()).sponsor_pilot);
  if (!flags.sponsor_onboarding) return <InvolvedTemplate page={page} />;

  const sp = await searchParams;
  const { supabase, user } = await getSession();
  const db = supabase ?? createPublicClient();
  const { data: evData } = db ? await db.rpc("sponsor_open_events") : { data: null };
  const events = (evData ?? []) as OpenEvent[];
  const chosen = events.find((e) => e.id === sp.event || (e.slug && e.slug === sp.event)) ?? null;
  const area = !chosen && (sp.area === "1" || !!pilotCity(sp.city));

  let businesses: Biz[] = [];
  let mine: Mine[] = [];
  let contact = { name: "", email: "", phone: "" };
  if (user && supabase) {
    const [b, m, p] = await Promise.all([
      supabase.from("businesses").select("id, name, city, province, contact_phone, contact_email").eq("owner_id", user.id).order("created_at"),
      supabase.rpc("sponsor_mine"),
      supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    ]);
    businesses = (b.data ?? []) as Biz[];
    mine = (m.data ?? []) as Mine[];
    contact = { name: (p.data?.full_name as string | null) ?? "", email: businesses[0]?.contact_email ?? user.email ?? "", phone: businesses[0]?.contact_phone ?? "" };
  }
  const cityDefault = pilotCity(sp.city)?.code ?? cityOf(businesses[0]);
  const back = area ? `/get-involved/sponsor-event?area=1${cityDefault ? `&city=${cityDefault}` : ""}#apply` : applyHref({ event: chosen?.id ?? null });

  return (
    <>
      <InvolvedTemplate page={page}><Pitch /></InvolvedTemplate>

      <Section id="events" title="Events open for sponsors" intro="Approved dates and venues only. Applying is free and holds no kiosk or ad slot; we quote event by event.">
        <div className="mt-6"><Tiers /></div>
        {events.length > 0 ? (
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{events.map((e) => <EventCard key={e.id} e={e} />)}</ul>
        ) : (
          <div className="card mt-6 p-5"><p className="font-bold">No event is open for sponsors right now.</p><p className="mt-1 text-muted">Tell us your area and we will let you know when one opens.</p>
            <a href="?area=1#apply" className="btn btn-primary mt-3">Notify me when an event opens in my area</a></div>
        )}
      </Section>

      <Section id="apply" title={area ? "Notify me when an event opens in my area" : chosen ? "Apply for this event" : "Apply to sponsor"} className="scroll-mt-24">
        <div className="mt-4 max-w-3xl space-y-4">
          {sp.err && <Notice tone="danger">{sponsorError(sp.err)}</Notice>}
          {sp.event && !chosen && <Notice>This event is not open for sponsors any more. Choose another event above.</Notice>}
          {!chosen && !area ? (
            <p className="text-muted">Choose <a href="#events" className="font-semibold text-primary underline">an event above</a>, or <a href="?area=1#apply" className="font-semibold text-primary underline">ask us to tell you when an event opens in your area</a>.</p>
          ) : !user ? (
            <div className="card p-5"><p>Sponsors apply with their FLAME PH account and business listing, so we never ask for the same details twice.</p>
              <div className="mt-3 flex flex-wrap gap-2"><Link href={`/join?next=${encodeURIComponent(back)}`} className="btn btn-primary">Sign up free</Link><Link href={`/login?next=${encodeURIComponent(back)}`} className="btn btn-outline">Log in</Link></div></div>
          ) : chosen && mine.some((m) => m.event_id === chosen.id && !["declined", "cancelled", "withdrawn"].includes(m.status)) ? (
            <div className="card p-5"><p>You already applied to sponsor this event.</p>
              <Link href={`/get-involved/sponsor-event/applications/${mine.find((m) => m.event_id === chosen.id && !["declined", "cancelled", "withdrawn"].includes(m.status))!.id}`} className="btn btn-primary mt-3">See my application</Link></div>
          ) : businesses.length === 0 ? (
            <div className="card p-5"><p>Add your business listing first. We use its name, city and category for your application.</p>
              <Link href="/account/business" className="btn btn-primary mt-3">Add my business</Link></div>
          ) : (
            <ApplyForm event={chosen} area={area} cityDefault={cityDefault} businesses={businesses} contact={contact} />
          )}
        </div>
      </Section>

      {mine.length > 0 && (
        <Section id="my-applications" title="Your sponsor applications">
          <ul className="mt-4 grid max-w-3xl gap-3">
            {mine.map((m) => (
              <li key={m.id}><Link href={`/get-involved/sponsor-event/applications/${m.id}`} className="card flex flex-wrap items-center justify-between gap-2 p-4 hover:bg-bg-soft">
                <span><strong>{m.event_title ?? `Events in ${pilotCity(m.city_code)?.label ?? "my area"}`}</strong><span className="block text-sm text-muted">{m.business_name}{m.kiosk_label ? ` · ${m.kiosk_label}` : ""}</span></span>
                <span className="chip">{statusLabel(m.status)}{m.status === "offer_sent" && m.offer_state === "accepted" ? " · accepted, waiting for approval" : m.status === "offer_sent" ? " · please answer" : ""}</span>
              </Link></li>
            ))}
          </ul>
          {flags.campaigns && mine.some((m) => m.status === "confirmed" || m.status === "delivered") && (
            <p className="mt-4"><Link href="/account/campaigns" className="btn btn-outline btn-sm">Make or manage your sponsor card</Link></p>
          )}
        </Section>
      )}
    </>
  );
}
