import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { saveProfile } from "../actions";
import { StagePicker } from "@/components/StagePicker";
import { ProvinceCityPicker } from "@/components/ProvinceCityPicker";
import { validPlace } from "@/lib/ph-towns";
import { saveMemberType, saveRegistration, removeRegistration } from "../investor-actions";
import { ProfileTypePicker } from "@/components/profile/ProfileTypePicker";
import { MemberTypeGuide } from "@/components/profile/MemberTypeGuide";
import { Notice } from "@/components/ui";
import { AvatarPicker } from "@/components/shell/AvatarPicker";
import { PhotoChanger } from "@/components/people/PhotoChanger";
import { BusinessProfileForm, ProfileShowcaseTips } from "@/components/profile/BusinessProfileForm";
import { mediaUrl } from "@/lib/content";
import { INVESTOR_ERRORS, isMemberType, REGISTRATION_LABEL_MEANING, REGISTRATION_LABEL_MEANING_TL, REGULATORS, registrationLabel, type MemberType, type Regulator } from "@/lib/investor";

const INVESTOR_DONE: Record<string, string> = {
  type: "Profile type saved. See where to start below. It applies to posts you make from now on.",
  registration: "Registration sent. A FLAME PH admin will look for it on the regulator's public list.",
  removed: "Registration removed. The label is no longer shown.",
};

export default async function Profile({ searchParams }: { searchParams: Promise<{ welcome?: string; error?: string; investor_error?: string; investor_done?: string; bp_error?: string; bp_done?: string }> }) {
  const { supabase, user } = await requireUser("/account/profile");
  const sp = await searchParams;
  const { data: p } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  // Before the 0026 update the column is missing and everyone is a business owner.
  const typeAvailable = Boolean(p && "member_type" in p);
  const memberType: MemberType = isMemberType(p?.member_type) ? p.member_type : "business";
  const investor = memberType === "investor_funder";
  const { data: reg } = investor ? await supabase.from("investor_registrations").select("regulator, registered_name, reg_number, status, checked_at").eq("user_id", user.id).maybeSingle() : { data: null };
  const { data: biz } = await supabase.from("businesses").select("logo_url").eq("owner_id", user.id).not("logo_url", "is", null).order("created_at").limit(1).maybeSingle();
  const logo = (biz?.logo_url as string | null) ?? null;
  const label = reg?.status === "seen" ? registrationLabel({ regulator: reg.regulator as Regulator, checked_at: reg.checked_at }) : null;
  return (
    <div className="max-w-xl">
      <h1 className="text-3xl font-extrabold text-primary">{sp.welcome ? "Maligayang pagdating!" : "My profile"}</h1>
      {sp.welcome && <p className="mt-2 text-muted">Tell us a bit about you so we can send the right resources and events.</p>}
      {sp.welcome && !p?.business_stage && (
        <div className="card mt-6 p-5">
          <h2 className="text-lg font-extrabold">Nasaan na ang negosyo mo?</h2>
          <p className="mt-1 text-sm text-muted">One tap. You can change it anytime below.</p>
          <StagePicker back="/account/profile?welcome=1" narrow />
        </div>
      )}
      <ProfileShowcaseTips />
      {p && "avatar_path" in p && (
        <section id="photos" aria-labelledby="photo-h" className="card mt-6 scroll-mt-24 space-y-4 p-5">
          <h2 id="photo-h" className="text-lg font-extrabold">Profile photo and cover photo</h2>
          <p className="text-sm text-muted">Use a clear photo of your face: it is printed on your <Link href="/account#member-id" className="underline">digital ID</Link>. <Link href={`/card/${user.id}`} className="font-semibold underline">See your business card</Link></p>
          <AvatarPicker userId={user.id} name={p.full_name ?? ""} avatarPath={(p.avatar_path as string | null) ?? null} logoPath={logo} />
          {"cover_path" in p && (
            <div className="space-y-2">
              <p className="text-sm font-semibold">Cover photo</p>
              <div className="relative h-28 overflow-hidden rounded-xl bg-gradient-to-r from-[#003289] via-[#00246b] to-[#c63d0c] sm:h-36">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.cover_path && <img src={mediaUrl(p.cover_path as string) ?? ""} alt="Your cover photo" className="h-full w-full object-cover" />}
                <PhotoChanger kind="cover" userId={user.id} has={Boolean(p.cover_path)} className="absolute bottom-2 right-2" />
              </div>
            </div>
          )}
        </section>
      )}
      {sp.error === "place" ? (
        <div role="alert" className="mt-6"><Notice tone="danger">Please choose your province and your city or municipality from the lists. Your profile was not saved yet.</Notice></div>
      ) : p && !validPlace(p.province ?? "", p.city ?? "") && (
        <div role="status" className="mt-6"><Notice tone="info">Please choose your province and your city or municipality from the lists below, then press Save profile. We use them to put you in your local chapter and show members and events near you.</Notice></div>
      )}
      <form action={saveProfile} className="card mt-6 space-y-4 p-5">
        <div><label className="label" htmlFor="fn">Full name *</label><input id="fn" name="full_name" required defaultValue={p?.full_name ?? ""} autoComplete="name" className="input" /></div>
        <div><label className="label" htmlFor="mb">Mobile number</label><input id="mb" name="mobile" type="tel" inputMode="tel" defaultValue={p?.mobile ?? ""} placeholder="09XX XXX XXXX" className="input" /></div>
        <ProvinceCityPicker province={p?.province ?? null} city={p?.city ?? null} idPrefix="pf" />
        <div>
          <label className="label" htmlFor="st">Business stage</label>
          <select id="st" name="business_stage" defaultValue={p?.business_stage ?? ""} className="input">
            <option value="">Pumili…</option>
            <option value="discover">Discover: may idea pa lang</option>
            <option value="start">Start: bagong negosyo</option>
            <option value="build">Build: inaayos ang sistema</option>
            <option value="grow">Grow: dumarami ang customers</option>
            <option value="scale">Scale: lalawak na</option>
          </select>
        </div>
        <p className="text-sm text-muted">Newsletter and privacy choices are now in <Link className="text-mph underline" href="/account/settings">Settings</Link>.</p>
        <p className="text-sm text-muted">Signed in as {user.email}</p>
        <button className="btn btn-primary">Save profile</button>
      </form>

      <BusinessProfileForm p={p as Record<string, unknown> | null} available={Boolean(p && "headline" in p)} error={sp.bp_error} done={sp.bp_done === "1"} />

      <section id="profile-type" aria-labelledby="profile-type-h" className="card mt-6 scroll-mt-24 space-y-4 p-5">
        <h2 id="profile-type-h" className="text-lg font-extrabold">Profile type</h2>
        {sp.investor_done && INVESTOR_DONE[sp.investor_done] && <div role="status"><Notice tone="ok">{INVESTOR_DONE[sp.investor_done]}</Notice></div>}
        {sp.investor_error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm font-semibold text-danger">{INVESTOR_ERRORS[sp.investor_error] ?? INVESTOR_ERRORS.failed}</p>}
        {!typeAvailable ? <p className="text-sm text-muted">{INVESTOR_ERRORS.unavailable}</p> : (
          <form action={saveMemberType} className="space-y-3">
            <ProfileTypePicker value={memberType} />
            <button className="btn btn-primary min-h-11">Save profile type</button>
          </form>
        )}
      </section>

      {typeAvailable && <MemberTypeGuide type={memberType} />}

      {investor && (
        <section id="registration" aria-labelledby="registration-h" className="card mt-6 scroll-mt-24 space-y-4 p-5">
          <h2 id="registration-h" className="text-lg font-extrabold">Registration or licence (optional)</h2>
          <p className="text-sm text-muted">If you are registered or licensed with a regulator, tell us the name and number. Only you and FLAME PH admins can see them. An admin looks for them on the regulator&apos;s public list.</p>
          {label && <p className="text-sm"><span className="rounded-full bg-bg-soft px-2 py-0.5 font-semibold">{label}</span></p>}
          {reg?.status === "submitted" && <p className="text-sm text-muted">Waiting for an admin to check.</p>}
          {reg?.status === "not_found" && <p className="text-sm text-muted">An admin could not find this on the regulator&apos;s public list, so no label is shown. Check the details and send them again.</p>}
          <div className="rounded-xl bg-bg-soft p-3 text-sm">
            <p className="font-semibold">What the label means</p>
            <p className="mt-1">{REGISTRATION_LABEL_MEANING}</p>
            <p className="mt-1" lang="fil">{REGISTRATION_LABEL_MEANING_TL}</p>
          </div>
          <form action={saveRegistration} className="space-y-3">
            <div>
              <label className="label" htmlFor="rg">Regulator</label>
              <select id="rg" name="regulator" required defaultValue={reg?.regulator ?? ""} className="input">
                <option value="" disabled>Choose…</option>
                {(Object.keys(REGULATORS) as Regulator[]).map((r) => <option key={r} value={r}>{REGULATORS[r]}</option>)}
              </select>
            </div>
            <div><label className="label" htmlFor="rn">Registered name (as on the certificate)</label><input id="rn" name="registered_name" required minLength={2} maxLength={160} defaultValue={reg?.registered_name ?? ""} className="input" /></div>
            <div><label className="label" htmlFor="rno">Registration or licence number</label><input id="rno" name="reg_number" required minLength={2} maxLength={60} defaultValue={reg?.reg_number ?? ""} className="input" /></div>
            <p className="text-xs text-muted">Changing these clears an earlier check.</p>
            <button className="btn btn-primary min-h-11">{reg ? "Send again" : "Send for checking"}</button>
          </form>
          {reg && <form action={removeRegistration}><button className="btn btn-outline min-h-11">Remove my registration</button></form>}
        </section>
      )}
    </div>
  );
}
