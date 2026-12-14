import Link from "next/link";
import { notFound } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { PromoRecap, type RecapItem } from "@/components/sponsors/PromoRecap";
import { History, OfferTerms, StatusSteps, Summary, offerState, type Detail } from "@/components/sponsors/SponsorParts";
import { DELIVERABLE_CHANNELS, SPONSOR_TIERS, sponsorError, statusLabel } from "@/lib/sponsors";
import { confirmSponsor, sendSponsorOffer, setSponsorStatus } from "../actions";

export const metadata = { title: "Sponsor application", robots: { index: false } };

type Kiosk = { id: string; label: string; venue_approved: boolean; allows_sampling: boolean; allows_selling: boolean; has_power: boolean; application_id: string | null };

const DONE: Record<string, string> = {
  under_review: "Review started.", declined: "Application declined.", delivered: "Marked delivered.", cancelled: "Sponsorship cancelled; any kiosk was freed.",
  offer: "Offer sent. The sponsor accepts or declines the exact version.", confirmed: "Final approval given.",
};
const NOTICE: Record<string, string> = {
  test: "Test mode: the sponsor was NOT messaged; a [TEST] copy went to your own Inbox.",
  preview: "Preview copy of the site: nobody was messaged.",
  sent: "The sponsor was notified.",
  skipped: "No notice was sent.",
};
const ROWS = 6;

export default async function Page({ params, searchParams }: { params: Promise<{ app_id: string }>; searchParams: Promise<{ done?: string; notice?: string; err?: string }> }) {
  const { app_id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(app_id)) notFound();
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const { data, error } = await ctx.supabase.rpc("sponsor_application_detail", { p_app: app_id });
  if (error || !data) notFound();
  const x = data as Detail;
  const a = x.application;
  const latest = x.offers[0] ?? null;
  let kiosks: Kiosk[] = [];
  if (x.event && (x.can.confirm || x.can.offer)) {
    const { data: k } = await ctx.supabase.rpc("event_kiosk_list", { p_event: x.event.id });
    kiosks = (k ?? []) as Kiosk[];
  }
  // Phase 8 (0052): what the sponsor sees in their promotion recap; the full checklist is in Promotion checklist.
  const recap = a.status === "confirmed" || a.status === "delivered" ? await ctx.supabase.rpc("sponsor_promo_recap", { p_app: app_id }) : null;
  const fits = kiosks.filter((k) => k.venue_approved && !k.application_id && (!a.needs_sampling || k.allows_sampling) && (!a.needs_selling || k.allows_selling) && (!a.needs_power || k.has_power));
  const defaults = latest ?? null;
  return (
    <div className="max-w-4xl space-y-5">
      <p><Link href="/admin/sponsors" className="font-semibold text-primary underline">← Sponsors</Link></p>
      <h1 className="text-2xl font-extrabold text-primary">{x.business.name}</h1>
      {sp.done && DONE[sp.done] && <Notice tone="ok">{DONE[sp.done]} {sp.notice && NOTICE[sp.notice]}</Notice>}
      {sp.err && <Notice tone="danger">{sponsorError(sp.err)}</Notice>}
      {!x.business.public && <Notice tone="info">This business listing is not public on the directory yet. It can still sponsor, but no public card or logo can be shown for it until the listing is published and approved.</Notice>}
      <div className="card p-5"><StatusSteps status={a.status} staff /></div>
      <div className="card p-5"><h2 className="mb-3 font-extrabold">Application</h2><Summary x={x} showContacts /></div>

      {latest && (
        <div className="card p-5"><h2 className="font-extrabold">Latest offer (version {latest.version})</h2>
          <p className="mb-3 text-sm font-semibold text-flame-strong">{offerState(latest)}</p><OfferTerms o={latest} /></div>
      )}

      <div id="actions" className="card scroll-mt-24 space-y-4 p-5">
        <h2 className="font-extrabold">What you can do now</h2>
        {x.can.review && (
          <form action={setSponsorStatus}><input type="hidden" name="application_id" value={a.id} /><input type="hidden" name="to" value="under_review" />
            <button className="btn btn-primary">Start review</button></form>
        )}
        {x.can.confirm && (
          <form action={confirmSponsor} className="space-y-2 rounded-xl border-2 border-ok p-4">
            <input type="hidden" name="application_id" value={a.id} />
            <p className="font-bold">Final team approval</p>
            <p className="text-sm">The sponsor accepted offer version {latest?.version}. Approving confirms the sponsorship{latest?.kiosk_included ? " and gives one free venue-approved kiosk right now" : ""}.</p>
            {latest?.kiosk_included && (fits.length === 0
              ? <Notice tone="danger">No free venue-approved kiosk fits this sponsor&apos;s needs. <Link href={`/admin/sponsors/kiosks?event=${x.event?.id}`} className="underline">Add or approve a kiosk</Link>, or send a new offer without a kiosk.</Notice>
              : <div><label className="label" htmlFor="kiosk_id">Kiosk</label>
                  <select id="kiosk_id" name="kiosk_id" className="input" defaultValue=""><option value="">First free kiosk that fits</option>{fits.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></div>)}
            <button className="btn btn-primary">Give final approval</button>
          </form>
        )}
        {!x.can.confirm && a.status === "offer_sent" && latest?.accepted_at && !ctx.isAdmin && <p className="text-sm">The sponsor accepted. An admin now gives final team approval.</p>}
        {x.can.deliver && (
          <form action={setSponsorStatus} className="space-y-2"><input type="hidden" name="application_id" value={a.id} /><input type="hidden" name="to" value="delivered" />
            <label className="label" htmlFor="note-d">Note (optional)</label><input id="note-d" name="note" maxLength={1000} className="input" placeholder="e.g. Booth ran all day, 1 Facebook post done" />
            <button className="btn btn-primary">Mark delivered</button></form>
        )}
        {x.can.decline && (
          <details><summary className="cursor-pointer font-semibold text-primary underline">Decline this application</summary>
            <form action={setSponsorStatus} className="mt-2 space-y-2"><input type="hidden" name="application_id" value={a.id} /><input type="hidden" name="to" value="declined" />
              <label className="label" htmlFor="note-x">Reason (the sponsor sees it)</label><input id="note-x" name="note" required maxLength={1000} className="input" />
              <button className="btn btn-danger btn-sm">Decline</button></form></details>
        )}
        {x.can.cancel && (
          <details><summary className="cursor-pointer font-semibold text-primary underline">Cancel this sponsorship (admins)</summary>
            <form action={setSponsorStatus} className="mt-2 space-y-2"><input type="hidden" name="application_id" value={a.id} /><input type="hidden" name="to" value="cancelled" />
              <label className="label" htmlFor="note-c">Reason (the sponsor sees it)</label><input id="note-c" name="note" required maxLength={1000} className="input" />
              <p className="text-sm text-muted">Any open offer closes, any kiosk is freed, and the cancellation terms of the accepted offer apply.</p>
              <button className="btn btn-danger btn-sm">Cancel sponsorship</button></form></details>
        )}
        {!Object.entries(x.can).some(([k, v]) => v && k !== "withdraw" && k !== "answer") && <p className="text-muted">Nothing to do: {statusLabel(a.status)}.</p>}
      </div>

      {x.can.offer && (
        <form id="offer" action={sendSponsorOffer} className="card scroll-mt-24 space-y-4 p-5">
          <input type="hidden" name="application_id" value={a.id} />
          <h2 className="font-extrabold">{latest ? `Send a new offer (version ${latest.version + 1})` : "Send an offer"}</h2>
          {latest && <p className="text-sm text-muted">A new version replaces the current one{latest.accepted_at ? ", even though the sponsor already accepted it: they must accept the new version before final approval" : ""}.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="tier">Sponsor type</label>
              <select id="tier" name="tier" className="input" defaultValue={defaults?.tier ?? a.tier}>{(Object.keys(SPONSOR_TIERS) as (keyof typeof SPONSOR_TIERS)[]).map((k) => <option key={k} value={k}>{SPONSOR_TIERS[k].label}</option>)}</select></div>
            <div><label className="label" htmlFor="cash">Cash amount in pesos (leave empty if in-kind only)</label>
              <input id="cash" name="cash" inputMode="decimal" className="input" placeholder="e.g. 5,000" defaultValue={defaults?.cash_centavos != null ? String(defaults.cash_centavos / 100) : ""} /></div>
          </div>
          <div><label className="label" htmlFor="in_kind_terms">In-kind items or services (exact)</label>
            <textarea id="in_kind_terms" name="in_kind_terms" rows={3} maxLength={2000} className="input" defaultValue={defaults?.in_kind_terms ?? a.contribution_note ?? ""} /></div>
          <label className="flex items-start gap-3"><input type="checkbox" name="kiosk" className="mt-1 h-5 w-5" defaultChecked={defaults?.kiosk_included ?? (a.needs_booth && !!x.event)} disabled={!x.event} />
            <span>Include one venue-approved kiosk{!x.event && " (only for a specific event)"}<span className="block text-sm text-muted">{x.event ? `${kiosks.filter((k) => k.venue_approved && !k.application_id).length} free venue-approved kiosk(s) for this event now. The kiosk is given only at final approval.` : ""}</span></span></label>
          <fieldset className="space-y-3"><legend className="label">Placements and dates (name each one exactly)</legend>
            {Array.from({ length: ROWS }).map((_, i) => (
              <div key={i} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_9rem_9rem]">
                <label className="sr-only" htmlFor={`channel_${i}`}>Where {i + 1}</label>
                <select id={`channel_${i}`} name={`channel_${i}`} className="input" defaultValue=""><option value="">Where…</option>{Object.entries(DELIVERABLE_CHANNELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                <label className="sr-only" htmlFor={`what_${i}`}>What exactly {i + 1}</label>
                <input id={`what_${i}`} name={`what_${i}`} maxLength={200} className="input" placeholder="What exactly, e.g. 1 thank-you post with photo" />
                <label className="sr-only" htmlFor={`starts_${i}`}>From {i + 1}</label><input id={`starts_${i}`} name={`starts_${i}`} type="date" className="input" />
                <label className="sr-only" htmlFor={`ends_${i}`}>To {i + 1}</label><input id={`ends_${i}`} name={`ends_${i}`} type="date" className="input" />
              </div>
            ))}
            <p className="text-sm text-muted">This release shows sponsors on FLAMEPH.org only. Other sites and social posts are done by hand; write them here so the sponsor sees exactly what is promised.</p>
          </fieldset>
          <div><label className="label" htmlFor="reschedule_terms">If the event is rescheduled</label>
            <textarea id="reschedule_terms" name="reschedule_terms" required minLength={5} rows={2} maxLength={2000} className="input" defaultValue={defaults?.reschedule_terms ?? "If FLAME PH moves the event, your sponsorship moves to the new date. If you cannot join the new date, you may withdraw and any cash given is returned in full."} /></div>
          <div><label className="label" htmlFor="cancellation_terms">If it is cancelled</label>
            <textarea id="cancellation_terms" name="cancellation_terms" required minLength={5} rows={2} maxLength={2000} className="input" defaultValue={defaults?.cancellation_terms ?? "If FLAME PH cancels the event, any cash given is returned in full and unused in-kind items are returned. If you cancel less than 7 days before the event, please tell your coordinator; items already used cannot be returned."} /></div>
          <div className="max-w-xs"><label className="label" htmlFor="expires">Sponsor must answer by (optional)</label><input id="expires" name="expires" type="date" className="input" /></div>
          <p className="text-sm text-muted">No payment is collected on the website. The sponsor sees this offer word for word and accepts this exact version.</p>
          <button className="btn btn-primary">Send offer</button>
        </form>
      )}

      {x.offers.length > 1 && (
        <details className="card p-5"><summary className="cursor-pointer font-extrabold">Earlier offer versions ({x.offers.length - 1})</summary>
          <div className="mt-3 space-y-5">{x.offers.slice(1).map((o) => <div key={o.id} className="border-t border-line pt-3"><p className="mb-2 text-sm font-semibold">Version {o.version}: {offerState(o)}</p><OfferTerms o={o} /></div>)}</div></details>
      )}
      {recap && !recap.error && (
        <div className="space-y-2">
          <PromoRecap items={(recap.data ?? []) as RecapItem[]} />
          <p><Link href="/admin/sponsors/promotion" className="font-semibold text-primary underline">Open the promotion checklist</Link> to plan, approve and record each item{(recap.data ?? []).length === 0 ? " (press “Bring in promised items” there first)" : ""}.</p>
        </div>
      )}
      <div className="card p-5"><h2 className="mb-3 font-extrabold">History</h2><History items={x.history} /></div>
    </div>
  );
}
