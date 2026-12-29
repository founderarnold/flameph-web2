import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { REAL_ESTATE_ADMIN_SECTIONS } from "@/lib/real-estate-admin";
import { REQUEST_STEPS, REQUEST_TITLE, requestGroup, requestStatus, requestSummary } from "@/lib/property-requests";

export const metadata = { title: "My property requests", robots: { index: false } };

const TONE = { info: "bg-primary-soft text-primary", ok: "bg-ok-soft text-ok", warn: "bg-warn-soft text-warn", muted: "bg-bg-soft text-muted" } as const;
const when = (iso: string) => new Date(iso).toLocaleDateString("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });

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
    return { id: r.id, reference: r.reference_number, group, status: requestStatus(group, r.status), summary: requestSummary(group, answers), created_at: r.created_at, updated_at: r.updated_at };
  })).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold text-primary">My property requests</h1>
        <p className="mt-2 text-muted">Every real estate form you sent, and where it is now.</p>
      </div>
      {requests === null ? (
        <EmptyState title="We could not load your requests." text="Nothing is lost. Please try again in a few minutes." />
      ) : requests.length === 0 ? (
        <EmptyState title="No property requests yet." text="Forms you send while logged in show here. For one you sent before logging in, contact us with its reference number." cta={{ href: "/real-estate-for-msmes", label: "Start a property request" }} />
      ) : (
        <>
          <ul className="space-y-3" data-property-requests={requests.length}>
            {requests.map((r) => (
              <li key={r.id} className="card p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="text-lg font-bold">{REQUEST_TITLE[r.group]}</h2>
                  <span className={`rounded-full px-3 py-1 text-sm font-semibold ${TONE[r.status.tone]}`}>{r.status.text}</span>
                </div>
                {(r.group === "referrals" || r.group === "careers") && r.status.tone === "ok" && <Link href="/account/mapiles-properties" className="inline-flex min-h-11 items-center font-bold text-primary underline">Copy Mapiles properties to my storefront</Link>}
                {(r.group === "referrals" || r.group === "careers") && r.status.tone === "ok" && <Link href="/account/referrals" className="flex min-h-11 items-center font-bold text-primary underline">My partner links, notes and people I referred</Link>}
                {r.group === "refer_seller" && <Link href="/account/referrals" className="flex min-h-11 items-center font-bold text-primary underline">See everyone I referred</Link>}
                {r.summary && <p className="mt-1 [overflow-wrap:anywhere]">{r.summary}</p>}
                {r.status.step !== null && (
                  <ol className="mt-4 grid grid-cols-4 gap-1.5" aria-label="Progress">
                    {REQUEST_STEPS.map((step, i) => (
                      <li key={step} aria-current={i === r.status.step ? "step" : undefined} className={`border-t-4 pt-1.5 text-sm font-semibold leading-tight ${i <= (r.status.step ?? -1) ? "border-ok text-ok" : "border-line text-muted"}`}>{step}</li>
                    ))}
                  </ol>
                )}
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
      <p className="text-sm text-muted">Question about a request? <Link className="inline-flex min-h-11 items-center font-semibold text-primary underline" href="/contact">Contact us</Link> and mention the reference number.</p>
    </div>
  );
}
