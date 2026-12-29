import Link from "next/link";
import { setRealEstateStatus } from "@/app/admin/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { ApplicantUpdate, ToldNotice } from "@/components/real-estate/ApplicantUpdate";
import { ListPager } from "@/components/real-estate/ListPager";
import { APPLICANT_SECTIONS, getTeams } from "@/lib/accreditation-server";
import { adminContext } from "@/lib/admin/guard";
import { fetchAll } from "@/lib/paging";
import { pageOf } from "@/lib/properties";
import { REQUEST_TITLE, requestStatus } from "@/lib/property-requests";
import { REAL_ESTATE_ADMIN_SECTIONS } from "@/lib/real-estate-admin";
import { FIRST_TEAM, LICENSE_KIND, PARTNER_TITLES, STANDING, agentCode, licenseShows, ownLicense, partnerRole, partnerTitle, standingOf, type Standing } from "@/lib/real-estate-roles";
import { accredit, saveTeam, stopAccreditation } from "./actions";

export const metadata = { title: "Accreditation" };

type Section = (typeof APPLICANT_SECTIONS)[number];
type Row = { id: string; reference_number: string; user_id: string | null; name: string | null; email: string | null; mobile: string | null; status: string; created_at: string; application: Record<string, unknown> | null };
type Applicant = Row & { section: Section; standing: Standing; team: string | null };

const ERR: Record<string, string> = {
  choose: "Choose the position and the Mapiles team first.", agreement: "Tick that you checked the signed accreditation agreement.", code: "That isn't a Mapiles agent code. Paste their mapiles.ai link, or type the number after ref=.",
  taken: "Another approved partner already uses that agent code. Check it with the applicant.", team: "Write the name of the team.",
};
const say = (a: Record<string, unknown> | null, k: string) => (typeof a?.[k] === "string" ? (a[k] as string).trim() : "");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium" });
const input = "input mt-1 min-h-12 w-full text-base";

/** Everyone who applied to sell for Mapiles Realty Corporate H (or another Mapiles team), and the button that accredits them. */
export default async function Accreditation({ searchParams }: { searchParams: Promise<{ show?: string; team?: string; q?: string; page?: string; open?: string; err?: string; told?: string; saved?: string }> }) {
  const [sp, { db, user }] = await Promise.all([searchParams, adminContext(["super_admin", "admin"])]);
  const [teams, ...lists] = await Promise.all([getTeams(db), ...APPLICANT_SECTIONS.map((x) => fetchAll<Row>((a, b) => db.from(REAL_ESTATE_ADMIN_SECTIONS[x].table).select("id, reference_number, user_id, name, email, mobile, status, created_at, application").order("created_at", { ascending: false }).order("id").range(a, b)))]);
  const teamOf = (typed: string) => teams.find((t) => t.toLowerCase() === typed.toLowerCase()) ?? (typed || null);
  const all: Applicant[] = lists.flatMap((rows, i) => rows.map((r) => ({ ...r, section: APPLICANT_SECTIONS[i], standing: standingOf(APPLICANT_SECTIONS[i], r.status, r.application), team: teamOf(say(r.application, "partner_team")) })))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const opened = all.find((r) => r.id === sp.open);
  const show = (sp.show && sp.show in STANDING ? sp.show : opened?.standing ?? "waiting") as Standing, q = (sp.q ?? "").trim().toLowerCase().slice(0, 80);
  const found = all.filter((r) => r.standing === show && (!sp.team || (sp.team === "none" ? !r.team : r.team === sp.team)) && (!q || `${r.name} ${r.email} ${r.mobile} ${r.reference_number}`.toLowerCase().includes(q)));
  const at0 = opened ? Math.floor(Math.max(0, found.findIndex((r) => r.id === opened.id)) / 20) + 1 : sp.page;
  const { items, at, pages } = pageOf(found, sp.page ?? at0, 20);
  const href = (o: Record<string, string>) => `/admin/real-estate/accreditation?${new URLSearchParams(Object.entries({ show, team: sp.team ?? "", q, ...o }).filter(([, v]) => v))}`;
  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <Link href="/admin/real-estate" className="inline-flex min-h-11 items-center text-sm font-bold text-mph underline">Real Estate overview</Link>
        <h1 className="text-3xl font-extrabold text-primary">Accreditation</h1>
        <p className="mt-1 text-muted">Approve the people who sell for {FIRST_TEAM}. Only admins and accredited members can put Mapiles properties on a MarketplacePH storefront. The public can only see the properties and ask.</p>
      </div>
      <ToldNotice told={sp.told} err={sp.err} />
      {sp.err && ERR[sp.err] && <p role="alert" className="rounded-xl bg-warn-soft px-4 py-3 font-semibold">{ERR[sp.err]}</p>}
      {sp.saved && <p role="status" className="rounded-xl bg-ok-soft px-4 py-3 font-semibold text-ok">Saved.</p>}
      <nav aria-label="Applicants" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{(Object.keys(STANDING) as Standing[]).map((k) => (
        <Link key={k} href={href({ show: k, page: "" })} aria-current={k === show ? "page" : undefined} className={`card flex min-h-16 flex-col justify-center p-3 ${k === show ? "border-2 border-primary" : ""}`} data-tab={k}>
          <span className="text-2xl font-extrabold text-primary">{all.filter((r) => r.standing === k).length}</span><span className="text-sm font-semibold">{STANDING[k]}</span></Link>
      ))}</nav>
      <form className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input type="hidden" name="show" value={show} />
        <label className="block"><span className="sr-only">Name, email or mobile</span><input name="q" type="search" defaultValue={sp.q} placeholder="Name, email or mobile" className="input min-h-12 w-full text-base" /></label>
        <label className="block"><span className="sr-only">Mapiles team</span><select name="team" defaultValue={sp.team ?? ""} className="input min-h-12 w-full text-base"><option value="">All teams</option>{teams.map((t) => <option key={t}>{t}</option>)}<option value="none">No team yet</option></select></label>
        <button className="btn btn-outline min-h-12">Search</button>
      </form>
      {items.length === 0 && <p className="card p-5 text-muted">{show === "waiting" && !q && !sp.team ? "Nobody is waiting for approval." : "Nobody here."}</p>}
      <ul className="space-y-3">{items.map((r) => {
        const a = r.application, role = partnerRole(r.section === "referrals" ? [{ answers: a, at: "" }] : [], r.section === "careers" ? [{ answers: a, at: "" }] : []), license = ownLicense(a);
        const asks = partnerTitle(say(a, "partner_title") || say(a, "position_applied")), listed = r.team && teams.includes(r.team) ? r.team : FIRST_TEAM;
        return (
          <li key={r.id} id={`r-${r.id}`} className="scroll-mt-24">
            <details open={sp.open === r.id} className="card p-4" data-applicant={r.standing}>
              <summary className="cursor-pointer"><span className="text-lg font-extrabold text-primary [overflow-wrap:anywhere]">{r.name || "No name"}</span>
                <span className="mt-1 block text-[15px] text-muted">{[role?.kind === "affiliate" ? "Affiliate marketer" : asks, r.team ?? "No team yet", [say(a, "city"), say(a, "province")].filter(Boolean).join(", "), day(r.created_at)].filter(Boolean).join(" · ")}</span>
                <span className="mt-1 block text-sm font-bold">{requestStatus(r.section, r.status, a ?? {}).text}{license && !licenseShows(license) ? " · PRC license to check" : ""}</span></summary>
              <div className="mt-4 grid gap-4 border-t border-line pt-4 lg:grid-cols-2">
                <div className="min-w-0 space-y-4">
                  <dl className="grid gap-2 text-[15px]">
                    {([["Applied as", `${REQUEST_TITLE[r.section]} (${r.reference_number})`], ["They said", say(a, "participation") || say(a, "position_applied")], ["Mobile", r.mobile], ["Email", r.email], ["Agent code", role?.code], ["Team they wrote", say(a, "partner_team")], ["Own PRC license", license ? `${LICENSE_KIND[license.kind]}, no. ${license.no}, valid until ${license.until}${licenseShows(license) ? " (checked)" : ""}` : ""]] as [string, string | null | undefined][]).filter(([, v]) => v).map(([k, v]) => (
                      <div key={k}><dt className="text-sm font-bold text-muted">{k}</dt><dd className="[overflow-wrap:anywhere]">{v}</dd></div>))}
                  </dl>
                  <Link href={`/admin/real-estate/${r.section}?open=${r.id}#r-${r.id}`} className="inline-flex min-h-11 items-center font-bold text-primary underline">{license && !licenseShows(license) ? "Check their PRC license and all answers" : "See all their answers"}</Link>
                  <form action={accredit} className="space-y-3 rounded-xl border-2 border-ok/40 p-4" data-accredit={r.id}>
                    <input type="hidden" name="record_id" value={r.id} /><input type="hidden" name="section" value={r.section} />
                    <h2 className="font-extrabold text-primary">{r.standing === "accredited" ? "Position, team and code" : "Accredit this person"}</h2>
                    <label className="label block">Position<select name="partner_title" required defaultValue={role?.title ?? asks ?? ""} className={input}><option value="">Choose</option>{PARTNER_TITLES.map((t) => <option key={t}>{t}</option>)}</select></label>
                    <label className="label block">Mapiles team<select name="partner_team" required defaultValue={listed} className={input}>{teams.map((t) => <option key={t}>{t}</option>)}</select></label>
                    <label className="label block">Their own Mapiles agent code<input name="partner_code" defaultValue={role?.kind === "accredited" ? role.code ?? "" : agentCode(a?.mapiles_code) ?? ""} maxLength={2000} placeholder="https://mapiles.ai/?ref=12345678" className={input} /></label>
                    <label className="flex min-h-11 items-start gap-3"><input type="checkbox" name="agreement_ok" required defaultChecked={r.standing === "accredited"} className="mt-1 h-5 w-5 shrink-0" /><span>I checked their signed accreditation agreement with Mapiles Realty.</span></label>
                    <SubmitButton className={`btn min-h-12 w-full ${r.standing === "accredited" ? "btn-outline" : "btn-primary"}`}>{r.standing === "accredited" ? "Save changes" : "Approve and accredit"}</SubmitButton>
                  </form>
                  {r.standing === "waiting" && r.section === "referrals" && role?.kind === "affiliate" && (
                    <form action={setRealEstateStatus}><input type="hidden" name="record_id" value={r.id} /><input type="hidden" name="section" value="referrals" /><input type="hidden" name="from" value="accreditation" />
                      <SubmitButton name="decide" value="approve" className="btn btn-outline min-h-12 w-full">Approve as affiliate marketer only</SubmitButton></form>)}
                  {r.standing === "accredited" && (
                    <form action={stopAccreditation}><input type="hidden" name="record_id" value={r.id} /><input type="hidden" name="section" value={r.section} />
                      <SubmitButton className="btn btn-outline min-h-12 w-full">Stop this accreditation</SubmitButton></form>)}
                </div>
                <ApplicantUpdate section={r.section} me={user.id} from="accreditation" record={{ id: r.id, status: r.status, user_id: r.user_id, email: r.email, mobile: r.mobile, answers: a ?? {} }} />
              </div>
            </details>
          </li>
        );
      })}</ul>
      <ListPager at={at} pages={pages} href={(n) => href({ page: String(n) })} />

      <section id="teams" className="card scroll-mt-24 p-4 sm:p-5" aria-labelledby="teams-title">
        <h2 id="teams-title" className="text-xl font-extrabold text-primary">Mapiles teams</h2>
        <p className="mt-1 text-muted">Add a team here when another Mapiles team joins. It then shows in the choices above.</p>
        <ul className="mt-3 divide-y divide-line border-y border-line">{teams.map((t) => (
          <li key={t} className="flex min-h-14 flex-wrap items-center justify-between gap-2 py-1"><span className="font-semibold [overflow-wrap:anywhere]">{t} <span className="text-sm font-normal text-muted">({all.filter((r) => r.standing === "accredited" && r.team === t).length} accredited)</span></span>
            {t !== FIRST_TEAM && <form action={saveTeam}><SubmitButton name="drop" value={t} className="btn btn-ghost min-h-11">Remove</SubmitButton></form>}</li>
        ))}</ul>
        <form action={saveTeam} className="mt-3 flex flex-col gap-2 sm:flex-row"><label className="min-w-0 flex-1"><span className="sr-only">Name of the new team</span><input name="team" required minLength={3} maxLength={80} placeholder="Name of the new team" className="input min-h-12 w-full text-base" /></label><SubmitButton className="btn btn-outline min-h-12">Add team</SubmitButton></form>
      </section>
    </div>
  );
}
