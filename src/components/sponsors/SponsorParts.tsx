import { SPONSOR_STATUS, SPONSOR_STEPS, SPONSOR_TIERS, CONTRIBUTIONS, channelLabel, peso, readDeliverables, stepIndex, statusLabel } from "@/lib/sponsors";
import { sessionWhen } from "@/lib/workshops";

// Pieces shared by the sponsor's own application page and Admin > Sponsors (Workshop Pilot Phase 5).

export type Offer = { id: string; version: number; tier: string; cash_centavos: number | null; in_kind_terms: string | null; deliverables: unknown;
  kiosk_included: boolean; reschedule_terms: string; cancellation_terms: string; terms_hash: string; sent_at: string; expires_at: string | null;
  accepted_at: string | null; declined_at: string | null; withdrawn_at: string | null };
export type Detail = {
  application: { id: string; kind: string; status: string; tier: string; contribution: string; contribution_note: string | null; promo_item: string | null;
    promo_url: string | null; needs_booth: boolean; needs_sampling: boolean; needs_selling: boolean; needs_power: boolean; contact_name: string;
    contact_phone: string | null; contact_email: string | null; city_code: string | null; created_at: string; mine: boolean };
  business: { id: string; name: string; slug: string; city: string | null; province: string | null; sector: string | null; public: boolean };
  event: { id: string; slug: string | null; type: string; title: string; starts_at: string; ends_at: string | null; venue: string | null; city: string | null; province: string | null; status: string } | null;
  kiosk: { label: string; map_url: string | null; allows_sampling: boolean; allows_selling: boolean; has_power: boolean } | null;
  offers: Offer[];
  history: { from: string | null; to: string; note: string | null; at: string; by_staff: boolean }[];
  can: Record<"review" | "decline" | "offer" | "confirm" | "deliver" | "cancel" | "withdraw" | "answer", boolean>;
};

const dt = (iso: string) => new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
const d = (ymd: string | null | undefined) => (ymd ? new Date(`${ymd}T00:00:00+08:00`).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium" }) : null);

/** Applied → Under review → Offer sent → Confirmed → Delivered, with the current one marked. Ended early: one line. */
export function StatusSteps({ status, staff = false }: { status: string; staff?: boolean }) {
  const at = stepIndex(status);
  if (at < 0) return <p className="rounded-xl bg-bg-soft p-3 font-semibold">{statusLabel(status)}: <span className="font-normal">{SPONSOR_STATUS[status]?.text}</span></p>;
  return (
    <>
      <ol className="grid grid-cols-5 gap-1" aria-label="Application steps">
        {SPONSOR_STEPS.map((s, i) => (
          <li key={s} aria-current={i === at ? "step" : undefined} className={`rounded-lg px-1 py-2 text-center text-xs font-bold sm:text-sm ${i < at ? "bg-ok-soft text-ok" : i === at ? "bg-primary text-primary-fg" : "bg-bg-soft text-muted"}`}>
            <span className="sr-only">{i < at ? "Done: " : i === at ? "Now: " : "Next: "}</span>{statusLabel(s)}
          </li>
        ))}
      </ol>
      {!staff && <p className="mt-2 text-[15px]">{SPONSOR_STATUS[status]?.text}</p>}
    </>
  );
}

export function OfferTerms({ o }: { o: Offer }) {
  const items = readDeliverables(o.deliverables);
  return (
    <dl className="space-y-3 text-[15px]">
      <div><dt className="font-bold">Sponsor type</dt><dd>{SPONSOR_TIERS[o.tier as keyof typeof SPONSOR_TIERS]?.label ?? o.tier}</dd></div>
      <div><dt className="font-bold">Your contribution</dt><dd>
        {o.cash_centavos != null && <span className="block">Cash: {peso(o.cash_centavos)}</span>}
        {o.in_kind_terms && <span className="block whitespace-pre-line">In-kind: {o.in_kind_terms}</span>}
      </dd></div>
      <div><dt className="font-bold">Kiosk</dt><dd>{o.kiosk_included ? "Included: one venue-approved kiosk at the event, given at final approval. Sampling, selling and electricity only where that kiosk allows it." : "Not included."}</dd></div>
      <div><dt className="font-bold">Placements and dates</dt><dd>
        {items.length === 0 ? "No marketing placements in this offer." : (
          <ul className="mt-1 space-y-1">{items.map((x, i) => (
            <li key={i} className="flex gap-2"><span aria-hidden className="mt-2 h-2 w-2 shrink-0 rounded-full bg-flame" /><span><strong>{channelLabel(x.channel)}</strong>: {x.what}{x.starts || x.ends ? ` (${[d(x.starts), d(x.ends)].filter(Boolean).join(" to ")})` : ""}</span></li>
          ))}</ul>
        )}
      </dd></div>
      <div><dt className="font-bold">If the event is rescheduled</dt><dd className="whitespace-pre-line">{o.reschedule_terms}</dd></div>
      <div><dt className="font-bold">If it is cancelled</dt><dd className="whitespace-pre-line">{o.cancellation_terms}</dd></div>
      {o.expires_at && <div><dt className="font-bold">Answer by</dt><dd>{dt(o.expires_at)}</dd></div>}
      <div className="text-sm text-muted">Offer version {o.version}, sent {dt(o.sent_at)}. Reference {o.terms_hash.slice(0, 10)}.</div>
    </dl>
  );
}

export const offerState = (o: Offer) =>
  o.accepted_at ? `Accepted ${dt(o.accepted_at)}` : o.declined_at ? `Declined ${dt(o.declined_at)}` : o.withdrawn_at ? `Replaced or closed ${dt(o.withdrawn_at)}` : "Waiting for the sponsor's answer";

export function Summary({ x, showContacts }: { x: Detail; showContacts: boolean }) {
  const a = x.application;
  const needs = [a.needs_booth && "kiosk or booth", a.needs_sampling && "free samples", a.needs_selling && "selling on site", a.needs_power && "electricity"].filter(Boolean).join(", ");
  return (
    <dl className="grid gap-3 text-[15px] sm:grid-cols-2">
      <div><dt className="font-bold">Business</dt><dd>{x.business.name}{x.business.city ? ` · ${x.business.city}` : ""}</dd></div>
      <div><dt className="font-bold">For</dt><dd>{x.event ? <>{x.event.title}<span className="block text-muted">{sessionWhen(x.event.starts_at, x.event.ends_at)}{x.event.venue ? ` · ${x.event.venue}` : ""}{x.event.status !== "scheduled" ? ` (${x.event.status})` : ""}</span></> : "Events in my area (notify me)"}</dd></div>
      <div><dt className="font-bold">Asked for</dt><dd>{SPONSOR_TIERS[a.tier as keyof typeof SPONSOR_TIERS]?.label ?? a.tier} · {CONTRIBUTIONS[a.contribution as keyof typeof CONTRIBUTIONS] ?? a.contribution}</dd></div>
      <div><dt className="font-bold">Needs</dt><dd>{needs || "None"}</dd></div>
      {(a.promo_item || a.promo_url) && <div><dt className="font-bold">Promoting</dt><dd>{a.promo_item}{a.promo_url && <a href={a.promo_url} target="_blank" rel="noopener noreferrer nofollow" className="block break-all text-primary underline">{a.promo_url}</a>}</dd></div>}
      {a.contribution_note && <div className="sm:col-span-2"><dt className="font-bold">Can give</dt><dd className="whitespace-pre-line">{a.contribution_note}</dd></div>}
      {showContacts && <div className="sm:col-span-2"><dt className="font-bold">Contact (private)</dt><dd>{a.contact_name}{a.contact_phone ? ` · ${a.contact_phone}` : ""}{a.contact_email ? ` · ${a.contact_email}` : ""}</dd></div>}
      {x.kiosk && <div className="sm:col-span-2"><dt className="font-bold">Kiosk</dt><dd>{x.kiosk.label}{x.kiosk.map_url && <> · <a href={x.kiosk.map_url} target="_blank" rel="noopener noreferrer" className="text-primary underline">map</a></>}<span className="block text-sm text-muted">{[x.kiosk.allows_sampling && "sampling allowed", x.kiosk.allows_selling && "selling allowed", x.kiosk.has_power && "has electricity"].filter(Boolean).join(", ") || "Display and demo only"}</span></dd></div>}
    </dl>
  );
}

export function History({ items }: { items: Detail["history"] }) {
  return (
    <ol className="space-y-2 text-[15px]">
      {items.map((h, i) => (
        <li key={i} className="flex gap-3"><span className="w-36 shrink-0 text-sm text-muted">{dt(h.at)}</span>
          <span><strong>{statusLabel(h.to)}</strong>{h.note ? <span className="text-muted"> · {h.note}</span> : null}</span></li>
      ))}
    </ol>
  );
}
