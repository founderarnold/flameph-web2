import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { manilaToday } from "@/lib/properties";
import { PERIODS, byMonth, changeText, partnerActivity, periodOf, tally, type Dated, type Period } from "@/lib/real-estate-results";
import { INQUIRY_KINDS, approvedNow, partnerNames, resultRows } from "@/lib/real-estate-results-server";
import { KIND_LABEL } from "@/lib/real-estate-roles";
import { KEEP_DAYS, dayName } from "@/lib/viewings";

export const metadata = { title: "Real estate results" };

const n = (v: number) => v.toLocaleString("en-PH");
const UNREAD = "Could not be read just now. Open this page again in a minute.";
type Part = [label: string, count: number];
type Waiting = { count: number; label: string; href: string };

function ResultCard({ id, title, rows, period, today, keep, parts, waiting, href, open }: { id: string; title: string; rows: Dated[] | null; period: Period; today: string; keep?: number; parts: Part[]; waiting: Waiting; href: string; open: string }) {
  const t = rows && tally(rows, period, today, keep), change = t && changeText(t, period);
  return (
    <section className="card flex flex-col p-5" data-result={id} aria-labelledby={`r-${id}`}>
      <h2 id={`r-${id}`} className="text-lg font-extrabold text-primary">{title}</h2>
      {!t ? <p className="mt-2 font-semibold text-warn">{UNREAD}</p> : <>
        <p className="mt-1 text-5xl font-extrabold text-primary" data-now>{n(t.now)}</p>
        {change && <p className="mt-1 text-sm text-muted" data-change>{change}</p>}
        <dl className="mt-3 space-y-1 border-t border-line pt-3 text-[15px]">{parts.map(([label, count]) => <div key={label} className="flex justify-between gap-3"><dt>{label}</dt><dd className="font-bold tabular-nums">{n(count)}</dd></div>)}</dl>
        {waiting.count > 0 && <Link href={waiting.href} className="mt-3 flex min-h-11 items-center rounded-xl bg-flame-soft px-3 font-bold text-flame-strong underline" data-waiting={waiting.count}>{n(waiting.count)} {waiting.label}</Link>}
      </>}
      <Link href={href} className="mt-auto inline-flex min-h-11 items-center pt-2 font-bold text-mph underline">{open}</Link>
    </section>
  );
}

/** How the real estate work is going, in numbers: what came in, what is waiting, and which partners are active. */
export default async function RealEstateResults({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const [{ db }, sp] = await Promise.all([adminContext(["super_admin", "admin"]), searchParams]);
  const period = periodOf(sp.days), today = manilaToday(), r = await resultRows(db);
  // Shown in the big number: introductions recorded to a partner. The rest is on its own line.
  const counted = r.referrals?.filter((x) => x.result === "counted") ?? null;
  const within = <T extends Dated>(rows: T[] | null, is: (x: T) => boolean) => (rows ? tally(rows.filter(is), period, today).now : 0);
  const now = <T,>(rows: T[] | null, is: (x: T) => boolean) => rows?.filter(is).length ?? 0;

  const approved = r.applications ? approvedNow(r.applications) : null, readable = approved && counted && r.viewings;
  const { active, quiet } = readable ? partnerActivity([...approved.keys()], counted, r.viewings!, period, today) : { active: [], quiet: [] };
  const names = await partnerNames(db, [...active.map((a) => a.id), ...quiet]);
  const kind = (id: string) => { const k = approved?.get(id); return k ? KIND_LABEL[k] : r.admins.includes(id) ? "Admin" : "Not an approved partner now"; };
  const kinds = [...(approved?.values() ?? [])], activeApproved = active.filter((a) => approved?.has(a.id)).length;
  const months = byMonth({ Inquiries: r.inquiries, Applications: r.applications, Referrals: counted, Viewings: r.viewings }, today, { Viewings: KEEP_DAYS });
  const long = PERIODS[period].toLowerCase();

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <Link href="/admin/real-estate" className="inline-flex min-h-11 items-center text-sm font-bold text-mph underline">Real Estate overview</Link>
        <h1 className="text-3xl font-extrabold text-primary">Results</h1>
        <p className="mt-1 max-w-3xl text-muted">How Real Estate for MSMEs is doing, in numbers. No buyer or applicant details are shown here.</p>
      </div>
      <nav aria-label="Period" className="flex flex-wrap gap-2">{(["7", "30", "90", "all"] as const).map((k) => (
        <Link key={k} href={`/admin/real-estate/results?days=${k}`} aria-current={k === period ? "page" : undefined} className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold ${k === period ? "border-primary bg-primary text-white" : "border-line text-primary"}`}>{PERIODS[k]}</Link>
      ))}</nav>

      <div className="grid gap-4 sm:grid-cols-2">
        <ResultCard id="inquiries" title="Property inquiries" rows={r.inquiries} period={period} today={today} href="/admin/real-estate/properties" open="Open the inquiries"
          parts={INQUIRY_KINDS.map((k) => [k, within(r.inquiries, (x) => x.kind === k)])}
          waiting={{ count: now(r.inquiries, (x) => x.status === "new"), label: "still marked New", href: "/admin/real-estate/properties?status=new" }} />
        <ResultCard id="applications" title="Applications received" rows={r.applications} period={period} today={today} href="/admin/real-estate/accreditation" open="Open the applicants"
          parts={[["Referral partners", within(r.applications, (x) => x.section === "referrals")], ["Careers with Corporate H", within(r.applications, (x) => x.section === "careers")], ["Of these, approved", within(r.applications, (x) => x.standing === "accredited" || x.standing === "affiliate")]]}
          waiting={{ count: now(r.applications, (x) => x.standing === "waiting"), label: "waiting for approval", href: "/admin/real-estate/accreditation" }} />
        <ResultCard id="referrals" title="Referrals from partners" rows={counted} period={period} today={today} href="/admin/real-estate/referred" open="See who referred whom"
          parts={[["Buyers and tenants", within(counted, (x) => x.who === "buyer")], ["Property owners", within(counted, (x) => x.who === "seller")], ["Not included: introduced earlier by someone else", within(r.referrals, (x) => x.result === "earlier")]]}
          waiting={{ count: now(r.referrals, (x) => x.asks), label: "to check for a partner", href: "/admin/real-estate/referred?show=ask" }} />
        <ResultCard id="viewings" title="Viewings asked for" rows={r.viewings} period={period} today={today} keep={KEEP_DAYS} href="/admin/real-estate/viewings" open="Open the viewings"
          parts={[["Confirmed or finished", within(r.viewings, (x) => x.status === "confirmed" || x.status === "done")], ["Still being arranged", within(r.viewings, (x) => x.status === "asked" || x.status === "offered")], ["Did not push through", within(r.viewings, (x) => ["declined", "cancelled", "lapsed"].includes(x.status))]]}
          waiting={{ count: now(r.viewings, (x) => x.status === "asked"), label: "waiting for the host", href: "/admin/real-estate/viewings" }} />
      </div>

      <section className="card p-5" aria-labelledby="partners" data-partners>
        <h2 id="partners" className="text-xl font-extrabold text-primary">Active partners</h2>
        {!readable ? <p className="mt-2 font-semibold text-warn">{UNREAD}</p> : <>
          <p className="mt-1"><b data-active>{n(activeApproved)}</b> of <b>{n(approved.size)}</b> approved partners were active ({long}). <span className="text-muted">{n(kinds.filter((k) => k === "accredited").length)} accredited, {n(kinds.filter((k) => k === "affiliate").length)} affiliate marketers.</span></p>
          <p className="mt-1 text-sm text-muted">Active means someone they introduced was recorded to them, or a buyer asked them to show a property.</p>
          {active.length === 0 ? <p className="mt-3 rounded-xl bg-bg-soft p-4">Nobody yet in this period.</p> : (
            <table className="mt-4 w-full text-left text-[15px]">
              <thead className="border-b border-line text-sm text-muted"><tr><th scope="col" className="py-2 pr-2 font-semibold">Partner</th><th scope="col" className="px-2 py-2 text-right font-semibold">Introduced</th><th scope="col" className="py-2 pl-2 text-right font-semibold">Viewings</th></tr></thead>
              <tbody>{active.slice(0, 100).map((a) => (
                <tr key={a.id} className="border-b border-line align-top last:border-0" data-partner>
                  <th scope="row" className="py-3 pr-2 font-normal"><span className="block font-bold [overflow-wrap:anywhere]">{names.get(a.id) ?? "Member"}</span><span className="block text-sm text-muted">{kind(a.id)}. Last: {dayName(a.last).split(", ")[1]}</span></th>
                  <td className="px-2 py-3 text-right text-lg font-bold tabular-nums">{n(a.referrals)}</td><td className="py-3 pl-2 text-right text-lg font-bold tabular-nums">{n(a.viewings)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          {active.length > 100 && <p className="mt-2 text-sm text-muted">Showing the 100 most active of {n(active.length)}.</p>}
          {quiet.length > 0 && <details className="mt-3"><summary className="flex min-h-11 cursor-pointer items-center font-semibold text-primary underline">{n(quiet.length)} approved {quiet.length === 1 ? "partner" : "partners"} without activity in this period</summary>
            <ul className="mt-1 grid gap-x-6 gap-y-1 sm:grid-cols-2" data-quiet>{quiet.slice(0, 200).map((id) => <li key={id} className="[overflow-wrap:anywhere]">{names.get(id) ?? "Member"} <span className="text-sm text-muted">({kind(id)})</span></li>)}</ul>
            {quiet.length > 200 && <p className="mt-2 text-sm text-muted">Showing the first 200.</p>}</details>}
        </>}
      </section>

      <section className="card p-5" aria-labelledby="months">
        <h2 id="months" className="text-xl font-extrabold text-primary">Month by month</h2>
        <ul className="mt-2 divide-y divide-line">{months.map((m, i) => (
          <li key={m.key} className="grid gap-2 py-3 sm:grid-cols-[8rem_1fr] sm:items-center" data-month={m.key}>
            <p className="font-bold">{m.label}{i === 0 && <span className="block text-sm font-normal text-muted">so far</span>}</p>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">{Object.entries(m.counts).map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-2 sm:block"><dt className="text-sm text-muted">{k}</dt><dd className="text-lg font-bold tabular-nums">{v === null ? <span aria-label="No number">–</span> : n(v)}</dd></div>)}</dl>
          </li>
        ))}</ul>
      </section>

      <section className="card p-5 text-sm text-muted" aria-labelledby="how">
        <h2 id="how" className="font-bold text-primary">How these are counted</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>One person can be in more than one number. For example, a buyer who sent a form from a partner&apos;s link is an inquiry and a referral.</li>
          <li>A question sent only in chat is counted when it came from a partner&apos;s link.</li>
          <li>Viewings are deleted {KEEP_DAYS} days after their day, so older ones show no number.</li>
          <li>This page counts introductions only. No sale, pay or commission is recorded here.</li>
        </ul>
      </section>
    </div>
  );
}
