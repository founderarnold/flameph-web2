import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice, PageHero, Section } from "@/components/ui";
import { PromoRecap, type RecapItem } from "@/components/sponsors/PromoRecap";
import { History, OfferTerms, StatusSteps, Summary, offerState, type Detail } from "@/components/sponsors/SponsorParts";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { sponsorFlags } from "@/lib/sponsor-flags";
import { SPONSOR_MONEY_NOTICE, sponsorError } from "@/lib/sponsors";
import { answerOffer, withdrawApplication } from "../../actions";

export const metadata = { title: "My sponsor application", robots: { index: false } };

// One sponsor application, for the sponsor who sent it (Workshop Pilot Phase 5). The database only returns it to that
// sponsor (or to a coordinator in scope), so another member gets "not found". An offer is accepted only as the exact
// version shown here, with the box ticked; the accepted version can never be edited afterwards (0049).

const DONE: Record<string, string> = {
  applied: "Application sent. Applying is free and holds no kiosk or ad slot. We will tell you when a coordinator reviews it.",
  accepted: "You accepted the offer. The FLAME PH team now gives final approval; any kiosk is given at that moment.",
  declined: "You declined the offer. The coordinator may send you a new one.",
  withdrawn: "Your application was withdrawn.",
};

export default async function Page({ params, searchParams }: { params: Promise<{ app_id: string }>; searchParams: Promise<{ done?: string; err?: string }> }) {
  const { app_id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(app_id)) notFound();
  const { supabase } = await requireUser(`/get-involved/sponsor-event/applications/${app_id}`);
  const { data, error } = await supabase.rpc("sponsor_application_detail", { p_app: app_id });
  if (error || !data) notFound();
  const x = data as Detail;
  const open = x.offers[0] && x.can.answer ? x.offers[0] : null;
  const accepted = x.offers.find((o) => o.accepted_at && !o.withdrawn_at) ?? null;
  // Phase 6: a confirmed sponsor makes their sponsor card from their public listing (only while the builder is on).
  // Phase 8 (0052): the promotion recap (only while the Reports switch is on; otherwise the database refuses and
  // nothing shows).
  const recap = x.application.status === "confirmed" || x.application.status === "delivered"
    ? await supabase.rpc("sponsor_promo_recap", { p_app: app_id }) : null;
  const cardLink = x.application.mine && (x.application.status === "confirmed" || x.application.status === "delivered")
    && sponsorFlags((await getSettings()).sponsor_pilot).campaigns;
  return (
    <>
      <PageHero fil="Sponsor an Event" title={x.event?.title ?? "Notify me when an event opens in my area"} intro={x.business.name} />
      <Section>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-5">
            {sp.done && DONE[sp.done] && <Notice tone="ok">{DONE[sp.done]}</Notice>}
            {sp.err && <Notice tone="danger">{sponsorError(sp.err)}</Notice>}
            <div className="card p-5"><h2 className="mb-3 text-lg font-extrabold">Where your application is</h2><StatusSteps status={x.application.status} /></div>
            {cardLink && (
              <div className="card p-5"><h2 className="text-lg font-extrabold">Your sponsor card</h2>
                <p className="mt-1 text-[15px]">Make the card that shows in the places and dates of your offer, from your public listing. The FLAME PH team approves it first.</p>
                <p className="mt-3"><Link href={`/account/campaigns/new?kind=workshop_sponsor&application=${x.application.id}`} className="btn btn-primary btn-sm">Make my sponsor card</Link>
                  {" "}<Link href="/account/campaigns" className="btn btn-outline btn-sm">My campaigns</Link></p></div>
            )}

            {open && (
              <div id="offer" className="card scroll-mt-24 border-2 border-flame p-5">
                <h2 className="text-lg font-extrabold">Your offer (version {open.version})</h2>
                <p className="mt-1 text-sm text-muted">Please read everything. You accept exactly what is written here.</p>
                <div className="mt-4"><OfferTerms o={open} /></div>
                <p className="mt-4 text-sm text-muted">{SPONSOR_MONEY_NOTICE}</p>
                <form action={answerOffer} className="mt-4 space-y-3">
                  <input type="hidden" name="application_id" value={x.application.id} />
                  <input type="hidden" name="offer_id" value={open.id} />
                  <input type="hidden" name="terms_hash" value={open.terms_hash} />
                  <label className="flex items-start gap-3"><input type="checkbox" name="agree" className="mt-1 h-5 w-5" />
                    <span>I accept this exact contribution, kiosk, placements and dates, and the reschedule and cancellation terms above, for {x.business.name}.</span></label>
                  <div className="flex flex-wrap gap-2">
                    <button name="answer" value="accept" className="btn btn-primary">Accept this offer</button>
                    <button name="answer" value="decline" className="btn btn-outline">Decline</button>
                  </div>
                </form>
              </div>
            )}

            {!open && accepted && (
              <div className="card p-5"><h2 className="text-lg font-extrabold">The offer you accepted (version {accepted.version})</h2>
                <p className="mt-1 text-sm text-muted">{offerState(accepted)}. This record cannot be changed.</p>
                <div className="mt-4"><OfferTerms o={accepted} /></div></div>
            )}

            <div className="card p-5"><h2 className="mb-3 text-lg font-extrabold">Your application</h2><Summary x={x} showContacts /></div>
          </div>
          <div className="space-y-5">
            {recap && !recap.error && <PromoRecap items={(recap.data ?? []) as RecapItem[]} />}
            <div className="card p-5"><h2 className="mb-3 text-lg font-extrabold">History</h2><History items={x.history} /></div>
            {x.can.withdraw && (
              <form action={withdrawApplication} className="card space-y-2 p-5">
                <input type="hidden" name="application_id" value={x.application.id} />
                <h2 className="font-extrabold">Changed your mind?</h2>
                <p className="text-sm text-muted">Withdrawing closes this application and any open offer. You can apply again later.</p>
                <button className="btn btn-outline btn-sm">Withdraw my application</button>
              </form>
            )}
            <p><Link href="/get-involved/sponsor-event#my-applications" className="font-semibold text-primary underline">← All my sponsor applications</Link></p>
          </div>
        </div>
      </Section>
    </>
  );
}
