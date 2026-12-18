import { POLICY_VERSION } from "@/lib/policy";
import { adminContext } from "@/lib/admin/guard";
import { saveEcosystemSwitches, savePhoneAlerts, saveSettings, saveSponsorPilot, saveWorkshopPilot } from "../actions";
import { alertFlags } from "@/lib/phone-alerts";
import { PushToggle } from "@/components/PushToggle";
import { sponsorFlags } from "@/lib/sponsor-flags";
import { pilotSettings } from "@/lib/workshops";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings";
import { Notice } from "@/components/ui";
import { saveCommunityFreshness } from "../communities/actions";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; switches?: string; pilot?: string; sponsor?: string; alerts?: string; freshness?: string }> }) {
  const sp = await searchParams;
  const { db, user } = await adminContext(["super_admin", "admin"]);
  const { data } = await db.from("settings").select("key,value");
  const s: Settings = { ...DEFAULT_SETTINGS, ...Object.fromEntries((data ?? []).map((r) => [r.key, r.value])) };
  const n = (label: string, name: string, v: number | undefined) => <div><label className="label" htmlFor={name}>{label}</label><input id={name} name={name} type="number" min={0} step="any" defaultValue={v ?? ""} className="input" /></div>;
  const t = (label: string, name: string, v?: string | null, type = "text") => <div><label className="label" htmlFor={name}>{label}</label><input id={name} name={name} type={type} defaultValue={v ?? ""} className="input" /></div>;
  const eco = ((data ?? []).find((r) => r.key === "ecosystem")?.value ?? {}) as { badges?: boolean; sso?: boolean };
  const pilot = pilotSettings((data ?? []).find((r) => r.key === "workshop_pilot")?.value);
  const sponsor = sponsorFlags((data ?? []).find((r) => r.key === "sponsor_pilot")?.value);
  const alerts = alertFlags((data ?? []).find((r) => r.key === "phone_alerts")?.value);
  const fresh = ((data ?? []).find((r) => r.key === "community_reach")?.value ?? {}) as { fresh_days?: number; stale_days?: number };
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-extrabold text-primary">Settings</h1>
      {sp.saved && <Notice tone="ok">Settings saved. The public site updates within 5 minutes.</Notice>}
      {sp.switches && <Notice tone="ok">Switches saved. They take effect within a minute; badges leave the other sites within 10 minutes.</Notice>}
      <form action={saveEcosystemSwitches} className="card space-y-3 p-5" aria-labelledby="eco-switches">
        <h2 id="eco-switches" className="font-bold">Ecosystem off switches (MarketplacePH and NegosyoDepot)</h2>
        <p className="text-sm text-muted">Use these if something goes wrong. No new version of the website is needed. Every change is written to the audit log.</p>
        <label className="flex items-start gap-3"><input type="checkbox" name="sso" defaultChecked={eco.sso !== false} className="mt-1 h-5 w-5" />
          <span><strong>Sign in with FLAME PH on the other sites.</strong> <span className="text-sm text-muted">Off: MarketplacePH uses only its own sign-in, NegosyoDepot&apos;s member area pauses, and members already signed in there are signed out within 5 minutes.</span></span></label>
        <label className="flex items-start gap-3"><input type="checkbox" name="badges" defaultChecked={eco.badges === true} className="mt-1 h-5 w-5" />
          <span><strong>Badges on the other sites (consent 3).</strong> <span className="text-sm text-muted">Off: no badge is shared with anyone, and both sites drop all badges within 10 minutes. The flameph.org badge is not affected.</span></span></label>
        <button className="btn btn-primary">Save switches</button>
      </form>
      {sp.alerts === "1" && <Notice tone="ok">Phone alert switches saved. They apply to the next alert.</Notice>}
      {sp.alerts === "error" && <Notice tone="danger">That didn&apos;t save. Please try again.</Notice>}
      <section id="phone-alerts" className="card scroll-mt-24 space-y-3 p-5" aria-labelledby="alerts-h">
        <h2 id="alerts-h" className="font-bold">Phone alerts (applications and decisions)</h2>
        <p className="text-sm text-muted">Alerts on the lock screen of Android phones and iPhones (FLAME PH added to the Home Screen), plus a notice in the Business inbox. Each person still chooses in their own Settings, and every email keeps its unsubscribe link. Preview copies of the site never send anything.</p>
        <PushToggle userId={user.id} compact />
        <form action={savePhoneAlerts} className="space-y-3">
          <label className="flex items-start gap-3"><input type="checkbox" name="staff" defaultChecked={alerts.staff} className="mt-1 h-5 w-5" />
            <span><strong>Alert admins about new applications</strong> <span className="text-sm text-muted">Founder and admins get a phone alert for every new form or role sign-up, partner application, Best Offer, complaint, sponsor application and campaign sent for review. Off: only the usual email to the FLAME PH inbox, as before.</span></span></label>
          <label className="flex items-start gap-3"><input type="checkbox" name="applicants" defaultChecked={alerts.applicants} className="mt-1 h-5 w-5" />
            <span><strong>Tell members about decisions on their applications</strong> <span className="text-sm text-muted">Members get a phone alert, an Inbox notice and an email when the team approves or declines their role sign-up or campaign, and a phone alert on top of today&apos;s notice for partner applications. Off (test only): members are not told; the admin who pressed the button gets a [TEST] copy instead.</span></span></label>
          <button className="btn btn-primary">Save phone alert switches</button>
        </form>
      </section>
      {sp.pilot && <Notice tone="ok">Workshop pilot saved. The Workshops page updates within 5 minutes.</Notice>}
      <form action={saveWorkshopPilot} id="workshop-pilot" className="card scroll-mt-24 space-y-3 p-5" aria-labelledby="pilot-h">
        <h2 id="pilot-h" className="font-bold">Workshop pilot (I want to attend)</h2>
        <p className="text-sm text-muted">Shows &quot;I want to attend&quot; and the sign-ups per city on /workshops, for NCR, CALABARZON and Central Luzon. Off: the form and counts are hidden; nothing already saved is lost.</p>
        <label className="flex items-start gap-3"><input type="checkbox" name="enabled" defaultChecked={pilot.enabled} className="mt-1 h-5 w-5" /><span><strong>Pilot on</strong></span></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="review_threshold">Review number: members are told automatically and the city is flagged</label><input id="review_threshold" name="review_threshold" type="number" min={2} max={1000} defaultValue={pilot.review_threshold} className="input" /></div>
          <div><label className="label" htmlFor="manual_min">Coordinators may send a notice by hand from</label><input id="manual_min" name="manual_min" type="number" min={1} max={1000} defaultValue={pilot.manual_min} className="input" /></div>
          <div><label className="label" htmlFor="offer_hours">Hours to confirm a seat offered from the waitlist (0 = give the seat at once)</label><input id="offer_hours" name="offer_hours" type="number" min={0} max={168} defaultValue={pilot.offer_hours} className="input" /></div>
          <div><span className="label">QR check-in at the venue</span><p className="text-sm text-muted">Off. Planned for a later phase.</p></div>
        </div>
        <button className="btn btn-primary">Save workshop pilot</button>
      </form>
      {sp.sponsor && <Notice tone="ok">Sponsor switches saved. Sponsor an Event updates within 5 minutes.</Notice>}
      <form action={saveSponsorPilot} id="sponsor-pilot" className="card scroll-mt-24 space-y-3 p-5" aria-labelledby="sponsor-h">
        <h2 id="sponsor-h" className="font-bold">Workshop sponsors (Sponsor an Event)</h2>
        <p className="text-sm text-muted">Off: the Sponsor an Event page looks exactly as before and nobody can apply. Nothing already saved is lost. Ad cards and placements are later steps and stay off.</p>
        <label className="flex items-start gap-3"><input type="checkbox" name="sponsor_onboarding" defaultChecked={sponsor.sponsor_onboarding} className="mt-1 h-5 w-5" />
          <span><strong>Sponsor onboarding on</strong> <span className="text-sm text-muted">Shows the sponsor message, open events and the apply form; links from Workshop Partner and workshop pages.</span></span></label>
        <label className="flex items-start gap-3"><input type="checkbox" name="kiosks" defaultChecked={sponsor.kiosks} className="mt-1 h-5 w-5" />
          <span><strong>Kiosks on</strong> <span className="text-sm text-muted">Coordinators can add venue-approved kiosks, and visitors see how many are free.</span></span></label>
        <label className="flex items-start gap-3"><input type="checkbox" name="notices" defaultChecked={sponsor.notices} className="mt-1 h-5 w-5" />
          <span><strong>Send sponsor notices to real sponsors</strong> <span className="text-sm text-muted">Off (test only): sponsors are not messaged; the staff member who presses a button gets a [TEST] copy instead. Preview copies of the site never message anyone.</span></span></label>
        <label className="flex items-start gap-3"><input type="checkbox" name="reports" defaultChecked={sponsor.reports} className="mt-1 h-5 w-5" />
          <span><strong>Sponsor and advertiser reports on</strong> <span className="text-sm text-muted">Owners see their own cards&apos; views, clicks and kiosk QR scans, and sponsors see their promotion recap. Numbers only. Admins always see Admin &gt; Sponsors &gt; Reports.</span></span></label>
        <label className="flex items-start gap-3"><input type="checkbox" name="public_feed" defaultChecked={sponsor.public_feed} className="mt-1 h-5 w-5" />
          <span><strong>Ecosystem feed on</strong> <span className="text-sm text-muted">www.flameph.org/api/sponsors/feed lists the cards an admin shared by hand, for the other FLAME PH websites and the social media team. Off: the feed is empty. It never posts anything.</span></span></label>
        <button className="btn btn-primary">Save sponsor switches</button>
      </form>
      {/* Community Reach Phase 5: the "current" and "stale" ages for community counts (owner chose 14 and 45 days). */}
      <form action={saveCommunityFreshness} id="community-freshness" className="card scroll-mt-24 space-y-3 p-5" aria-labelledby="fresh-h">
        <h2 id="fresh-h" className="font-bold">Community counts: when is a count too old?</h2>
        {sp.freshness === "saved" && <Notice tone="ok">Saved. The website uses the new numbers now.</Notice>}
        {sp.freshness === "bad" && <Notice tone="warn">Please type whole numbers: “current” from 1 day, “stale” up to 365 days, and “stale” bigger than “current”.</Notice>}
        {sp.freshness === "failed" && <Notice tone="warn">That didn&apos;t save. Please try again.</Notice>}
        <p className="text-sm text-muted">A count checked within the first number of days is current. After it, admins see “Update recommended”, and after the second number “Stale”. Visitors see “older count”, and the total says it includes older counts.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="fresh_days">Current for up to (days)</label><input id="fresh_days" name="fresh_days" type="number" min={1} max={364} step={1} required defaultValue={fresh.fresh_days ?? 14} className="input" /></div>
          <div><label className="label" htmlFor="stale_days">Stale after (days)</label><input id="stale_days" name="stale_days" type="number" min={2} max={365} step={1} required defaultValue={fresh.stale_days ?? 45} className="input" /></div>
        </div>
        <button className="btn btn-primary">Save count ages</button>
      </form>
      <form action={saveSettings} className="space-y-6">
        <fieldset className="card space-y-3 p-5"><legend className="px-1 font-bold">Official social media (leave empty to hide)</legend>
          {["facebook", "messenger", "tiktok", "youtube", "instagram", "linkedin", "x"].map((k) => t(k === "messenger" ? "Messenger (m.me link, used for merch inquiries)" : k[0].toUpperCase() + k.slice(1), `social_${k}`, s.social_links?.[k], "url"))}
        </fieldset>
        <fieldset className="card space-y-3 p-5"><legend className="px-1 font-bold">Statistics display</legend>
          {n("Show “Be one of our founding members” while members are below", "founding_members", s.stat_thresholds?.founding_members)}
          {n("Show AI helpful rate after this many ratings", "ai_helpful_min_ratings", s.stat_thresholds?.ai_helpful_min_ratings)}
          {t("Platform launch date", "launch_date", s.launch_date, "date")}
        </fieldset>
        <fieldset className="card grid gap-3 p-5 sm:grid-cols-2"><legend className="px-1 font-bold">Ka-FLAME AI daily question limits</legend>
          {(["guest", "free", "starter", "micro", "neo", "pro", "champion"] as const).map((k) => n(k[0].toUpperCase() + k.slice(1), `ai_${k}`, s.ai_limits?.[k]))}
          <div className="sm:col-span-2">{n("Monthly spend cap in USD (0 = no cap)", "ai_cap", s.ai_monthly_cap_usd)}</div>
          <div className="sm:col-span-2">{n("Most one member can use per month, in USD (0 = no per-member limit)", "ai_member_cap", s.ai_member_monthly_cap_usd ?? 2)}</div>
        </fieldset>
        <fieldset className="card space-y-3 p-5"><legend className="px-1 font-bold">Verified donation details (shown on Poverty Alleviation page)</legend>
          <p className="text-sm text-muted">Only enter official accounts in FLAME PH&apos;s registered name. Leave empty to show “not accepting online donations yet”.</p>
          {t("Bank", "don_bank", s.donation_details?.bank)}{t("Account name", "don_account_name", s.donation_details?.account_name)}{t("Account number", "don_account_no", s.donation_details?.account_no)}{t("GCash number", "don_gcash", s.donation_details?.gcash)}{t("Receipts process note", "don_receipts", s.donation_details?.receipts_note)}
        </fieldset>
        <fieldset className="card space-y-2 p-5"><legend className="px-1 font-bold">Legal documents</legend>
          <p className="text-sm text-muted">The Terms of Use, Community Guidelines and Privacy Notice are live as version {POLICY_VERSION}. A new version is published through a code change (src/lib/policy.ts), and members are asked to accept it on their next sign-in.</p>
          {(["terms", "privacy", "membership"] as const).map((k) => <input key={k} type="hidden" name={`legal_${k}`} value="on" />)}
        </fieldset>
        <button className="btn btn-primary">Save settings</button>
      </form>
    </div>
  );
}
