import Link from "next/link";
import { saveBusinessProfile } from "@/app/account/profile-actions";
import { AFFILIATION_SUGGESTIONS, PROFILE_LIMITS, cleanAffiliations } from "@/lib/member-profile";

const ERRORS: Record<string, string> = {
  website: "Please check your website link. It should look like www.yourbusiness.ph or https://yourbusiness.ph.",
  facebook: "Please use the link of your Facebook page (facebook.com/yourpage).",
  unavailable: "This part opens after FLAME PH finishes a small database update. Please try again later.",
  failed: "That didn't save. Please try again in a moment.",
};

type P = Record<string, unknown> | null;
const str = (p: P, k: string) => (p && typeof p[k] === "string" ? (p[k] as string) : "");
const bool = (p: P, k: string) => Boolean(p && p[k] === true);

/** Short guide: what other members see, and why a clear face photo matters on the digital ID. */
export function ProfileShowcaseTips() {
  return (
    <section aria-labelledby="tips-h" className="card mt-6 space-y-2 border-l-4 border-l-flame p-5">
      <h2 id="tips-h" className="text-lg font-extrabold">Tip: how members see your profile</h2>
      <p className="text-sm text-muted">When a member presses your name or photo, they see your business card. Everything below shows there, so fill it in like you would introduce yourself at a business meeting.</p>
      <ul className="space-y-1.5 text-sm">
        <li><b>Profile photo:</b> a clear photo of your face, looking at the camera, in good light (not a logo). It is printed on your FLAME PH digital ID, so other business owners see the founder behind the business name, the logo and the mini website. A real face makes your ID and profile more professional and easier to trust.</li>
        <li><b>Cover photo:</b> your shop, products, team or an event. A wide photo works best.</li>
        <li><b>Logo and business photos:</b> from your <Link href="/account/business" className="font-semibold underline">business listing</Link>. They show on your card and in the business directory.</li>
        <li><b>Mini website:</b> a preview picture of it shows on your card, with a Visit button.</li>
        <li><b>About your business, what you offer and what you are looking for:</b> help members see how you can work together.</li>
      </ul>
    </section>
  );
}

/** "Business profile and digital ID": headline, ID tags, background, offers, looking for, links, ID switches, affiliations. */
export function BusinessProfileForm({ p, available, error, done }: { p: P; available: boolean; error?: string; done?: boolean }) {
  const tags = Array.isArray(p?.id_tags) ? (p!.id_tags as string[]) : [];
  const affs = cleanAffiliations(p?.affiliations);
  const rows = [...affs, ...Array.from({ length: Math.max(2, Math.min(PROFILE_LIMITS.affiliations, affs.length + 1)) - affs.length }, () => ({ org: "", position: "", chapter: "" }))]
    .slice(0, PROFILE_LIMITS.affiliations);
  return (
    <section id="business-profile" aria-labelledby="bp-h" className="card mt-6 scroll-mt-24 space-y-4 p-5">
      <h2 id="bp-h" className="text-lg font-extrabold">Business profile and digital ID</h2>
      <p className="text-sm text-muted">Shown on your business card when members open your profile, and on your <Link href="/account#member-id" className="underline">FLAME PH digital ID</Link>.</p>
      {done && <p role="status" className="rounded-xl bg-ok-soft p-3 text-sm font-semibold text-ok">Saved. Members now see this on your business card and your digital ID.</p>}
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm font-semibold text-danger">{ERRORS[error] ?? ERRORS.failed}</p>}
      {!available ? <p className="text-sm text-muted">{ERRORS.unavailable}</p> : (
        <form action={saveBusinessProfile} className="space-y-5">
          <fieldset className="space-y-3">
            <legend className="font-bold">On your digital ID</legend>
            <div>
              <label className="label" htmlFor="bp-headline">Position or title</label>
              <input id="bp-headline" name="headline" maxLength={PROFILE_LIMITS.headline} defaultValue={str(p, "headline")} className="input" placeholder="Founder & CEO, Owner, Head Baker, Consultant…" />
            </div>
            <div>
              <p className="label" id="bp-tags">3 short words about what you do</p>
              <div className="grid gap-2 sm:grid-cols-3" role="group" aria-labelledby="bp-tags">
                {[0, 1, 2].map((i) => (
                  <input key={i} name="id_tag" aria-label={`Word ${i + 1}`} maxLength={PROFILE_LIMITS.tag} defaultValue={tags[i] ?? ""} className="input"
                    placeholder={["Kakanin maker", "Caterer", "Mentor"][i]} />
                ))}
              </div>
              <p className="mt-1 text-xs text-muted">Shown on the &quot;Business profile&quot; band of your ID. Left empty, your member type and business field show.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label" htmlFor="bp-web">Website</label><input id="bp-web" name="website_url" inputMode="url" maxLength={PROFILE_LIMITS.link} defaultValue={str(p, "website_url")} className="input" placeholder="www.yourbusiness.ph" /></div>
              <div><label className="label" htmlFor="bp-fb">Facebook page</label><input id="bp-fb" name="facebook_url" inputMode="url" maxLength={PROFILE_LIMITS.link} defaultValue={str(p, "facebook_url")} className="input" placeholder="facebook.com/yourpage" /></div>
            </div>
            <div className="rounded-xl bg-bg-soft p-3">
              <p className="text-sm font-semibold">Show on my digital ID and business card</p>
              <p className="text-xs text-muted">Off by default. Turn on only what you want other members to see.</p>
              <div className="mt-2 grid gap-1 sm:grid-cols-3">
                <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="id_show_mobile" defaultChecked={bool(p, "id_show_mobile")} className="h-5 w-5" /> My mobile number</label>
                <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="id_show_website" defaultChecked={bool(p, "id_show_website")} className="h-5 w-5" /> My website</label>
                <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="id_show_facebook" defaultChecked={bool(p, "id_show_facebook")} className="h-5 w-5" /> My Facebook page</label>
              </div>
              <p className="mt-1 text-xs text-muted">Your mobile number comes from the profile form above. Website and Facebook: the links here, or your business listing&apos;s when these are empty.</p>
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="font-bold">About you and your business</legend>
            <p className="text-xs text-muted">Help other MSMEs see why you joined FLAME PH and how you can work together.</p>
            <div><label className="label" htmlFor="bp-about">Business background</label>
              <textarea id="bp-about" name="about_business" rows={3} maxLength={PROFILE_LIMITS.text} defaultValue={str(p, "about_business")} className="input" placeholder="How your business started, how long you have been running it, where you serve customers." /></div>
            <div><label className="label" htmlFor="bp-offers">Products or services</label>
              <textarea id="bp-offers" name="offerings" rows={3} maxLength={PROFILE_LIMITS.text} defaultValue={str(p, "offerings")} className="input" placeholder="What you sell or offer, best sellers, who your customers are." /></div>
            <div><label className="label" htmlFor="bp-looking">What I am looking for from FLAME PH members</label>
              <textarea id="bp-looking" name="looking_for" rows={3} maxLength={PROFILE_LIMITS.text} defaultValue={str(p, "looking_for")} className="input" placeholder="Suppliers, resellers, a co-founder, mentors, partners for events, investors…" /></div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="font-bold">Affiliations and positions (optional)</legend>
            <p className="text-xs text-muted">Organisations you belong to, such as Rotary, Freemasonry, Knights of Columbus or the Eagles. Shown only if you tick the box below.</p>
            <datalist id="aff-orgs">{AFFILIATION_SUGGESTIONS.map((o) => <option key={o} value={o} />)}</datalist>
            <ul className="space-y-3">
              {rows.map((a, i) => (
                <li key={i} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-3">
                  <div><label className="label text-xs" htmlFor={`aff-org-${i}`}>Organisation</label><input id={`aff-org-${i}`} name="aff_org" list="aff-orgs" maxLength={80} defaultValue={a.org} className="input" placeholder="Rotary Club" /></div>
                  <div><label className="label text-xs" htmlFor={`aff-pos-${i}`}>Position</label><input id={`aff-pos-${i}`} name="aff_position" maxLength={60} defaultValue={a.position} className="input" placeholder="Member, Past President…" /></div>
                  <div><label className="label text-xs" htmlFor={`aff-ch-${i}`}>Club, lodge or chapter</label><input id={`aff-ch-${i}`} name="aff_chapter" maxLength={60} defaultValue={a.chapter} className="input" placeholder="Rotary Club of Naga" /></div>
                </li>
              ))}
            </ul>
            {rows.length < PROFILE_LIMITS.affiliations && <p className="text-xs text-muted">Save to add another row (up to {PROFILE_LIMITS.affiliations}).</p>}
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" name="show_affiliations" defaultChecked={bool(p, "show_affiliations")} className="h-5 w-5" /> Show my affiliations to other members</label>
          </fieldset>

          <button className="btn btn-primary min-h-11">Save business profile</button>
        </form>
      )}
    </section>
  );
}
