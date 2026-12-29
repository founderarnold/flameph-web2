import { standingOf } from "@/lib/real-estate-roles";
import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { AskTeam } from "@/components/real-estate/AskTeam";
import { requireUser } from "@/lib/auth";
import { REAL_ESTATE_ADMIN_SECTIONS } from "@/lib/real-estate-admin";
import { REQUEST_TITLE, isApplication, nextStep, requestGroup, requestStatus, requestSummary, stepsOf, teamUpdates } from "@/lib/property-requests";
import { BOOTCAMP } from "@/lib/real-estate-links";

export const metadata = { title: "My real estate applications and requests", robots: { index: false } };

const TONE = { info: "bg-primary-soft text-primary", ok: "bg-ok-soft text-ok", warn: "bg-warn-soft text-warn", muted: "bg-bg-soft text-muted" } as const;
const when = (iso: string) => new Date(iso).toLocaleDateString("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });

const QUICK = { app: ["What is the next step for me?", "When is the orientation?", "What is still missing?"], request: ["Is there any update?", "I want to add a detail: "] };

type Row = { id: string; reference_number: string; status: string; created_at: string; updated_at: string; [column: string]: unknown };

/**
 * Every real estate form this member sent while logged in, with its reference number and a plain status set by the team
 * in Admin. Read with the member's own login: the database (0013) only gives each member their own rows.
 */
export default async function MyPropertyRequests() {
  const { supabase, user } = await requireUser("/account/property-requests");
  const lists = await Promise.all(Object.entries(REAL_ESTATE_ADMIN_SECTIONS).map(async ([section, { table, dataColumn }]) => {
    const { data, error } = await supabase.from(table).select(`id, reference_number, status, created_at, updated_at, ${dataColumn}`)
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(30);
    return { section, dataColumn, rows: (data ?? []) as unknown as Row[], failed: Boolean(error) };
  }));
  // A list that could not be read must not look like "no requests".
  const requests = lists.some((l) => l.failed) ? null : lists.flatMap(({ section, dataColumn, rows }) => rows.map((r) => {
    const answers = (r[dataColumn] ?? null) as Record<string, unknown> | null;
    const group = requestGroup(section, answers);
    return { id: r.id, reference: r.reference_number, group, section, status: requestStatus(group, r.status, answers), next: nextStep(group, r.status), updates: teamUpdates(answers), summary: requestSummary(group, answers), created_at: r.created_at, updated_at: r.updated_at, seller: (section === "referrals" || section === "careers") && standingOf(section, r.status, answers) === "accredited" };
  })).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold text-primary">My real estate applications and requests</h1>
        <p className="mt-2 text-muted">Where each one is now, what to expect, and what to do next.</p>
      </div>
      {requests === null ? (
        <EmptyState title="We could not load your requests." text="Nothing is lost. Please try again in a few minutes." />
      ) : requests.length === 0 ? (
        <EmptyState title="Nothing here yet." text="Forms you send while logged in show here. For one you sent before logging in, contact us with its reference number." cta={{ href: "/real-estate-for-msmes", label: "Open Real Estate for MSMEs" }} />
      ) : (
        <>
          <ul className="space-y-3" data-property-requests={requests.length}>
            {requests.map((r) => (
              <li key={r.id} id={r.reference} className="card scroll-mt-24 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="text-lg font-bold">{REQUEST_TITLE[r.group]}</h2>
                  <span className={`rounded-full px-3 py-1 text-sm font-semibold ${TONE[r.status.tone]}`}>{r.status.text}</span>
                </div>
                {r.summary && <p className="mt-1 [overflow-wrap:anywhere]">{r.summary}</p>}
                {r.status.step !== null && (
                  <ol className="mt-4 grid grid-cols-4 gap-1.5" aria-label="Progress">
                    {stepsOf(r.group).map((step, i) => (
                      <li key={step} aria-current={i === r.status.step ? "step" : undefined} className={`border-t-4 pt-1.5 text-sm font-semibold leading-tight ${i <= (r.status.step ?? -1) ? "border-ok text-ok" : "border-line text-muted"}`}>{step}</li>
                    ))}
                  </ol>
                )}
                <dl className="mt-4 space-y-3 rounded-xl bg-bg-soft p-4" data-next>
                  <div><dt className="font-extrabold">What to expect</dt><dd>{r.next.expect}</dd></div>
                  <div><dt className="font-extrabold">What to do now</dt><dd>{r.next.todo}</dd></div>
                </dl>
                {isApplication(r.group) && r.status.tone === "ok" ? (
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap" data-approved-links>
                    {BOOTCAMP.open && <Link href={BOOTCAMP.path} className="btn btn-primary min-h-12">Start the bootcamp videos</Link>}
                    <Link href="/account/referrals" className={`btn min-h-12 ${BOOTCAMP.open ? "btn-outline" : "btn-primary"}`}>Open my partner links</Link>
                    <Link href="/account/follow-ups" className="btn btn-outline min-h-12">Who to contact today</Link>
                    <Link href="/account/viewings" className="btn btn-outline min-h-12">Property viewings</Link>
                    <Link href="/real-estate-for-msmes/properties" className="btn btn-outline min-h-12">Share a property</Link>
                    {r.seller && <Link href="/account/mapiles-properties#storefront" className="btn btn-outline min-h-12">Mapiles properties on my MarketplacePH storefront</Link>}
                  </div>
                ) : r.next.link && <Link href={r.next.link.href} className="btn btn-outline mt-3 min-h-12 w-full sm:w-auto">{r.next.link.label}</Link>}
                {r.updates.length > 0 && (
                  <section aria-label="Messages from the team" className="mt-4" data-team-updates={r.updates.length}>
                    <h3 className="font-extrabold">Messages from the team</h3>
                    <ul className="mt-2 space-y-2">{r.updates.map((u) => <li key={u.at} className="rounded-xl border-l-4 border-primary bg-primary-soft p-3"><p className="whitespace-pre-line [overflow-wrap:anywhere]">{u.text}</p><p className="mt-1 text-sm text-muted">{when(u.at)} · {requestStatus(r.group, u.status).text}</p></li>)}</ul>
                  </section>
                )}
                <AskTeam section={r.section} id={r.id} quick={isApplication(r.group) ? QUICK.app : QUICK.request} />
                <p className="mt-3 text-sm text-muted">
                  Reference <b className="font-mono text-fg">{r.reference}</b> · Sent {when(r.created_at)}
                  {when(r.updated_at) !== when(r.created_at) && ` · Updated ${when(r.updated_at)}`}
                </p>
              </li>
            ))}
          </ul>
          <Link href="/real-estate-for-msmes" className="btn btn-primary w-full sm:w-auto">Send another request</Link>
        </>
      )}
      <p className="text-sm text-muted">Sent a form without logging in? <Link className="inline-flex min-h-11 items-center font-semibold text-primary underline" href="/contact">Contact us</Link> with its reference number.</p>
    </div>
  );
}
