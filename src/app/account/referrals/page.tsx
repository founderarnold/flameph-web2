import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { BothRoles, MyRoleNotes } from "@/components/real-estate/PartnerRoleNotes";
import { ShareAction } from "@/components/share/ShareAction";
import { requireUser } from "@/lib/auth";
import { PROPERTIES_PATH, dayText, manilaToday, partnerReady, propertyPath } from "@/lib/properties";
import { getPartner, isPropertyPartner } from "@/lib/properties-server";
import { ASK_MAX, COUNT_DAYS, LINK_DAYS, PROGRESS, RESULT_TEXT, SOURCE_TEXT, partnerTag, withReferrer } from "@/lib/property-referral";
import { getAgreement, myReferrals, partnerRoleOf, type MyReferral } from "@/lib/property-referral-server";
import { LICENSE_ANSWERS, LICENSE_KIND, captionNote, licenseShows, type OwnLicense, type PartnerKind } from "@/lib/real-estate-roles";
import { SHARE_ORIGIN } from "@/lib/real-estate-share-meta";
import { createAdminClient } from "@/lib/supabase/server";
import { addAgentCode, askToCheck, saveLicense } from "./actions";

export const metadata = { title: "People I referred", robots: { index: false } };

const LINKS = [
  { path: PROPERTIES_PATH, title: "Properties for lease and sale", text: "For anyone who wants to look around.", tl: "Naghahanap ka ba ng pwesto o property? Tingnan ang mga property ng Mapiles Realty Corporate H.", en: "Looking for a place or a property? See the properties of Mapiles Realty Corporate H." },
  { path: "/real-estate-for-msmes/find-property", title: "Someone who needs a property", text: "They send what they are looking for.", tl: "Naghahanap ka ba ng pwesto o property? Sabihin mo lang dito ang kailangan mo at may specialist na tutulong.", en: "Need a place or a property? Say what you need here and a specialist will help." },
  { path: "/real-estate-for-msmes/sell-property", title: "Someone who wants to sell or lease out", text: "The owner sends the property details.", tl: "May property ka bang ibebenta o ipapaupa? Ipadala dito ang detalye at may specialist na tatawag sa iyo.", en: "Have a property to sell or lease out? Send the details here and a specialist will call you." },
];
/** Accredited partners invite freelancers with the same agent code, so the form already knows who invited them. */
const INVITE = { path: "/real-estate-for-msmes/referral-partner", title: "Invite a freelancer or part-timer", text: "They apply as a FLAME PH affiliate marketer, with you as the person who invited them.", tl: "Gusto mo bang mag-refer ng properties, part-time o freelance? Mag-apply dito bilang FLAME PH affiliate marketer.", en: "Want to refer properties part-time or as a freelancer? Apply here as a FLAME PH affiliate marketer." };
const TONE = { counted: "bg-ok-soft text-ok", earlier: "bg-warn-soft text-warn", removed: "bg-bg-soft text-muted" } as const;
const DONE: Record<string, string> = { asked: "Sent. Our team will check it and answer here.", code: "Saved. Your links are ready below.", license: "Saved. It shows on your posts once our team checks it with the PRC." };
const ERR: Record<string, string> = { empty: "Please write what we should check.", code: "That isn't a Mapiles agent code. Paste the mapiles.ai link that ends in ?ref= and a number, or type that number.", taken: "Another partner already uses that agent code. Please check it, or message our team.", license: "Please choose your license, type the number as it is on your PRC ID, and choose a valid-until date that has not passed.", failed: "That didn't send. Please try again." };

/** One person: first name, what they need, the progress in plain words, and a way to ask when the record looks wrong. */
function Person({ r }: { r: MyReferral }) {
  return (
    <li className="card p-4" data-referral={r.result}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><p className="text-lg font-bold [overflow-wrap:anywhere]">{r.name}</p><p className="text-sm text-muted">{r.who === "buyer" ? "Looking for a property" : "Selling or leasing out"} · {SOURCE_TEXT[r.source]}</p></div>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${TONE[r.result]}`}>{RESULT_TEXT[r.result].text}</span>
      </div>
      <p className="mt-2">Progress: <b>{PROGRESS[r.status] ?? "In progress"}</b></p>
      <p className="text-sm text-muted">{dayText(manilaToday(new Date(r.at)))}{r.property && <> · <Link href={propertyPath(r.property)} className="font-semibold text-primary underline">{r.property}</Link></>}</p>
      {RESULT_TEXT[r.result].why && <p className="mt-2 text-[15px]">{RESULT_TEXT[r.result].why}</p>}
      {r.answer && <p className="mt-2 rounded-xl bg-bg-soft p-3 text-[15px] [overflow-wrap:anywhere]"><b>Our answer:</b> {r.answer}</p>}
      {r.result !== "counted" && !r.answer && (r.asked ? <p className="mt-2 text-[15px] font-semibold">You asked us to check this. We will answer here.</p> : (
        <details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center font-semibold text-primary underline">I think this is wrong</summary>
          <form action={askToCheck} className="space-y-2 pb-1"><input type="hidden" name="referral" value={r.id} />
            <label className="label block">What should we check?<textarea name="ask" required rows={3} maxLength={ASK_MAX} className="input mt-1 w-full text-base" placeholder="Example: I introduced this person at the seminar on 3 December." /></label>
            <button className="btn btn-outline min-h-12 w-full sm:w-auto">Ask our team to check</button></form></details>
      ))}
    </li>
  );
}

/** The missing Mapiles code: their own (accredited), or the agent who invited them (affiliate marketer). */
function CodeBox({ kind }: { kind: PartnerKind }) {
  return (
    <form action={addAgentCode} className="card mt-3 space-y-3 border-2 border-primary/30 p-4" data-code-box={kind}>
      <h3 className="text-lg font-extrabold">{kind === "accredited" ? "Add your Mapiles agent code" : "Who invited you?"}</h3>
      <p>{kind === "accredited" ? "Your links here will then end in the same code as your mapiles.ai link." : "Your links must show which Mapiles agent they come from. Ask the Mapiles associate or manager who invited you for their affiliate link."}</p>
      <label className="label block">{kind === "accredited" ? "Your mapiles.ai affiliate link or agent code" : "Their mapiles.ai affiliate link or agent code"}
        <input name="agent" required maxLength={2000} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://mapiles.ai/?ref=12345678" className="input mt-1 min-h-12 w-full text-base" /></label>
      <button className="btn btn-primary min-h-12 w-full sm:w-auto">Save the code</button>
      <p className="text-sm text-muted">Check it before you save. Only our team can change it later.</p>
    </form>
  );
}

/** Only for accredited partners who hold their own license. Everyone's posts already show the license of Dr. Joliber Mapiles. */
function LicenseBox({ license, open }: { license?: OwnLicense; open: boolean }) {
  const status = !license ? "Only if you have one. Your posts already show the license of Dr. Joliber Mapiles."
    : licenseShows(license) ? "Checked. It shows on your posts beside the license of Dr. Joliber Mapiles."
    : license.checked ? "This date has passed, so it no longer shows on your posts. Please update it." : "Waiting for our team to check it with the PRC. It does not show on your posts yet.";
  const kind = license ? LICENSE_ANSWERS[license.kind] : "";
  return (
    <details id="license" open={open} className="card scroll-mt-24 p-4" data-license={license ? (licenseShows(license) ? "shown" : "waiting") : "none"}>
      <summary className="flex min-h-11 cursor-pointer flex-col justify-center"><span className="text-lg font-extrabold text-primary">Your own PRC license</span>
        {license && <span className="font-semibold">{LICENSE_KIND[license.kind].replace(/^l/, "L")}, no. {license.no}</span>}<span className="text-[15px] text-muted">{status}</span></summary>
      <form action={saveLicense} className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="label block sm:col-span-2">Which license do you have?<select name="own_license" required defaultValue={kind} className="input mt-1 min-h-12 w-full text-base"><option value="" disabled>Choose one</option><option>{LICENSE_ANSWERS.broker}</option><option>{LICENSE_ANSWERS.salesperson}</option>{license && <option value={LICENSE_ANSWERS.none}>I no longer have one. Remove it.</option>}</select></label>
        <label className="label block">License or accreditation number<input name="own_prc_no" defaultValue={license?.no} maxLength={20} autoComplete="off" className="input mt-1 min-h-12 w-full text-base" /></label>
        <label className="label block">Valid until<input name="own_prc_until" type="date" defaultValue={license?.until} className="input mt-1 min-h-12 w-full text-base" /></label>
        <button className="btn btn-primary min-h-12 w-full sm:col-span-2 sm:w-auto sm:justify-self-start">Save my license</button>
      </form>
    </details>
  );
}

/** For real estate partners: who they are here, their links, and the people they referred. Tracking only, no money. */
export default async function Referrals({ searchParams }: { searchParams: Promise<{ done?: string; err?: string }> }) {
  const [{ supabase, user }, sp] = await Promise.all([requireUser("/account/referrals"), searchParams]);
  const db = createAdminClient();
  const [allowed, role, list, agreement, partner, { data: me }] = await Promise.all([
    db ? isPropertyPartner(db, user.id) : false, db ? partnerRoleOf(db, user.id) : null, db ? myReferrals(db, user.id) : null, db ? getAgreement(db) : null,
    getPartner(), supabase.from("profiles").select("member_code").eq("id", user.id).maybeSingle(),
  ]);
  const tag = partnerTag(role, me?.member_code as string | undefined);
  const sharer = role && { kind: role.kind, title: role.title, agent: role.code, license: role.license };
  const links = role?.kind === "accredited" && role.code ? [...LINKS, INVITE] : LINKS;
  const ready = partnerReady(partner, manilaToday());
  const counted = (list ?? []).filter((r) => r.result === "counted");
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold text-primary">People I referred</h1>
        <p className="mt-2 text-muted">Buyers and property owners you introduced to Mapiles Realty Corporate H, and how far each one is.</p>
        {allowed && <div className="mt-3 flex flex-col gap-2 sm:flex-row"><Link href="/account/follow-ups" className="btn btn-primary min-h-12">Who to contact today</Link><Link href="/account/viewings" className="btn btn-outline min-h-12">Property viewings</Link></div>}
      </div>
      {sp.done && DONE[sp.done] && <p role="status" className="rounded-xl bg-ok-soft px-4 py-3 font-semibold text-ok">{DONE[sp.done]}</p>}
      {sp.err && <p role="alert" className="rounded-xl bg-warn-soft px-4 py-3 font-semibold">{ERR[sp.err] ?? ERR.failed}</p>}

      {!allowed && <EmptyState title="Your partner links open after approval." text="Apply as a referral partner first. Once you are approved, your own links show here and the people who use them are recorded to you." cta={{ href: "/real-estate-for-msmes/referral-partner", label: "Apply as a referral partner" }} />}
      {allowed && (role ? <MyRoleNotes role={role} agreement={agreement} /> : <section aria-label="The two kinds of partners"><BothRoles /></section>)}

      {allowed && role?.kind === "accredited" && <LicenseBox license={role.license} open={sp.err === "license"} />}

      {allowed && (
        <section aria-labelledby="my-links"><h2 id="my-links" className="text-xl font-extrabold text-primary">Your partner links</h2>
          {role && !role.code && <CodeBox kind={role.kind} />}
          {tag ? (
            <>
              <p className="mt-1 text-muted">Whoever sends a request or a question after opening your link is recorded to you. {role?.kind === "affiliate" ? "Your links have your FLAME PH code, then the last 4 digits of the Mapiles agent they come from." : role?.code ? "Your links end in the same agent code as your mapiles.ai link." : ""} The Share button on each <Link href={PROPERTIES_PATH} className="font-semibold text-primary underline">property</Link> uses your link too.</p>
              <ul className="mt-3 space-y-3">{links.map((l) => (
                <li key={l.path} className="card p-4" data-partner-link>
                  <h3 className="font-bold">{l.title}</h3><p className="text-sm text-muted">{l.text}</p>
                  <p className="mt-2 select-all rounded-lg bg-bg-soft px-3 py-2 font-mono text-sm [overflow-wrap:anywhere]">{SHARE_ORIGIN.replace(/^https:\/\//, "")}{withReferrer(l.path, tag)}</p>
                  <div className="mt-3"><ShareAction url={`${SHARE_ORIGIN}${withReferrer(l.path, tag)}`} title={l.title} heading={l.title} className="btn btn-primary min-h-12 w-full sm:w-auto"
                    captions={[{ lang: "tl", text: ready ? `${l.tl}\n\n${captionNote(partner, "tl", sharer)}` : l.tl }, { lang: "en", text: ready ? `${l.en}\n\n${captionNote(partner, "en", sharer)}` : l.en }]} /></div>
                </li>
              ))}</ul>
              <Link href="/account/buyers" className="btn btn-outline mt-3 min-h-12 w-full sm:w-auto">Buyer details form and my buyers</Link>
              <p className="mt-3">Does the owner prefer that you send it? <Link href="/real-estate-for-msmes/refer-seller" className="inline-flex min-h-11 items-center font-bold text-primary underline">Refer a property owner</Link></p>
            </>
          ) : role && !role.code ? null : <p className="mt-2 text-muted">Your member code is not ready yet. Open <Link href="/account" className="font-semibold text-primary underline">My account</Link> once, then come back.</p>}
        </section>
      )}

      {(allowed || (list?.length ?? 0) > 0) && (
        <section aria-labelledby="people"><h2 id="people" className="text-xl font-extrabold text-primary">People</h2>
          {list === null ? <p className="card mt-3 p-4">Recording starts soon. Your links already work, and each request already says who referred it.</p>
            : list.length === 0 ? <p className="card mt-3 p-4 text-muted">No one yet. Share a link above to start.</p> : (
              <>
                <dl className="mt-3 grid grid-cols-2 gap-3">{([["Buyers and tenants", "buyer"], ["Property owners", "seller"]] as const).map(([label, who]) => (
                  <div key={who} className="card flex flex-col-reverse justify-end p-3"><dt className="text-sm text-muted">{label} recorded to you</dt><dd className="text-3xl font-extrabold tabular-nums text-primary">{counted.filter((r) => r.who === who).length}</dd></div>
                ))}</dl>
                <ul className="mt-3 space-y-3">{list.map((r) => <Person key={r.id} r={r} />)}</ul>
              </>
            )}
        </section>
      )}

      <section aria-labelledby="how" className="rounded-2xl bg-bg-soft p-4 text-[15px]"><h2 id="how" className="font-extrabold">How it is recorded</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>The first introduction of a person counts for {COUNT_DAYS} days.</li>
          <li>Your link is remembered for {LINK_DAYS} days on the phone or computer that opened it.</li>
          <li>The person sees your name before they send, and can remove it.</li>
          <li>You see a first name and the progress only, never their number, budget or messages.</li>
          <li>This page records introductions only. It does not show or promise any pay.</li>
        </ul></section>
    </div>
  );
}
