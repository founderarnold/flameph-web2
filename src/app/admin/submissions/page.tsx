import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { setSubmissionStatus } from "../actions";
import { FORMS } from "@/lib/forms";
import { ApplicantUpdate, ToldNotice, type ApplicantRecord } from "@/components/real-estate/ApplicantUpdate";
import { requestGroup, requestStatus } from "@/lib/property-requests";
import { REAL_ESTATE_ADMIN_SECTIONS, propertyRequestKind, sectionOfType, type RealEstateAdminSection } from "@/lib/real-estate-admin";
import { APPROVALS, APPROVAL_LABEL, asApproval, isRoleSignup } from "@/lib/role-signups";

const DECISION_TONE = { pending: "bg-warn-soft text-warn", approved: "bg-ok-soft text-ok", not_approved: "bg-danger-soft text-danger" } as const;

export default async function Inbox({ searchParams }: { searchParams: Promise<{ type?: string; status?: string; approval?: string; told?: string; err?: string; open?: string }> }) {
  const sp = await searchParams;
  const { db, user } = await adminContext(["super_admin", "admin"]);
  let q = db.from("submissions").select("*").order("created_at", { ascending: false }).limit(200);
  if (sp.type) q = q.eq("type", sp.type);
  if (sp.status) q = q.eq("status", sp.status);
  if (sp.approval && (APPROVALS as string[]).includes(sp.approval)) q = q.eq("approval", sp.approval);
  const { data: rows } = await q;
  // Real estate forms are approved here too (owner, 29 Dec 2026), on the same record as Admin > Real estate.
  const records = new Map<string, { section: RealEstateAdminSection; record: ApplicantRecord }>();
  await Promise.all((Object.keys(REAL_ESTATE_ADMIN_SECTIONS) as RealEstateAdminSection[]).map(async (section) => {
    const ids = (rows ?? []).filter((r) => sectionOfType(r.type) === section).map((r) => r.id as string);
    if (!ids.length) return;
    const { table, dataColumn } = REAL_ESTATE_ADMIN_SECTIONS[section];
    const { data } = await db.from(table).select(`id, submission_id, status, user_id, email, mobile, ${dataColumn}`).in("submission_id", ids);
    for (const r of (data ?? []) as unknown as (ApplicantRecord & { submission_id: string; [k: string]: unknown })[]) records.set(r.submission_id, { section, record: { id: r.id, status: r.status, user_id: r.user_id, email: r.email, mobile: r.mobile, answers: (r[dataColumn] ?? {}) as Record<string, unknown> } });
  }));
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && ["type", "status", "approval"].includes(k)) as [string, string][]).toString();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-primary">Form inbox</h1>
        <a href={`/admin/export/submissions${qs ? `?${qs}` : ""}`} className="btn btn-outline">Export CSV</a>
      </div>
      <form className="flex flex-wrap gap-2">
        <select name="type" defaultValue={sp.type ?? ""} className="input w-auto max-w-full" aria-label="Form type"><option value="">All forms</option><option value="business-report">Business listing reports</option>{Object.values(FORMS).filter((f) => !f.saveAs).map((f) => <option key={f.type} value={f.type}>{f.title}</option>)}</select>
        <select name="status" defaultValue={sp.status ?? ""} className="input w-auto" aria-label="Status"><option value="">Any status</option><option>new</option><option>contacted</option><option>done</option></select>
        <select name="approval" defaultValue={sp.approval ?? ""} className="input w-auto" aria-label="Decision (role sign-ups)"><option value="">Any decision</option>{APPROVALS.map((a) => <option key={a} value={a}>{APPROVAL_LABEL[a]}</option>)}</select>
        <button className="btn btn-primary">Filter</button>
        <Link href="/admin/submissions" className="btn btn-ghost">Clear</Link>
      </form>
      <p className="text-sm text-muted">Role sign-ups (fulfillment hub operator, volunteer professional, resource speaker, affiliate) also get a decision: Approved or Not approved. The member sees it on their dashboard. For real estate, open a row to approve, send a message or chat.</p>
      <ToldNotice told={sp.told} err={sp.err} />
      {(rows ?? []).length === 0 ? <p className="text-muted">No submissions.</p> : (rows ?? []).map((r) => {
        const role = isRoleSignup(r.type, r.data);
        const approval = asApproval(r.approval);
        const re = records.get(r.id);
        const now = re && requestStatus(requestGroup(re.section, re.record.answers), re.record.status, re.record.answers);
        return (
        <details key={r.id} id={re ? `r-${re.record.id}` : undefined} open={Boolean(re) && sp.open === re?.record.id} className="card scroll-mt-24 p-4" data-submission={r.id} data-approval={role ? approval : undefined}>
          <summary className="cursor-pointer">
            <span className={`mr-2 rounded-full px-2 py-0.5 text-xs font-bold uppercase ${r.status === "new" ? "bg-flame-soft text-flame-strong" : r.status === "contacted" ? "bg-primary-soft text-primary" : "bg-ok-soft text-ok"}`}>{r.status}</span>
            {role && <span className={`mr-2 rounded-full px-2 py-0.5 text-xs font-bold ${DECISION_TONE[approval]}`}>{APPROVAL_LABEL[approval]}</span>}
            {now && <span className={`mr-2 rounded-full px-2 py-0.5 text-xs font-bold ${now.tone === "ok" ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"}`} data-now>{now.text}</span>}
            <b>{FORMS[r.type]?.title ?? r.type}</b>{r.type === "real-estate-property" && ` (${propertyRequestKind(r.data)})`} · {r.name ?? "—"} · <span className="text-sm text-muted">{new Date(r.created_at).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })}</span>
          </summary>
          <dl className="mt-3 grid gap-1 text-[15px]">
            {r.email && <div><dt className="inline font-semibold">Email: </dt><dd className="inline"><a className="underline" href={`mailto:${r.email}`}>{r.email}</a></dd></div>}
            {r.mobile && <div><dt className="inline font-semibold">Mobile: </dt><dd className="inline">{r.mobile}</dd></div>}
            {Object.entries(r.data as Record<string, string>).map(([k, v]) => <div key={k}><dt className="inline font-semibold">{k.replace(/_/g, " ")}: </dt><dd className="inline whitespace-pre-line">{v}</dd></div>)}
          </dl>
          {re && <div className="mt-4 max-w-2xl"><ApplicantUpdate section={re.section} record={re.record} me={user.id} from="inbox" /></div>}
          {re && <p className="mt-4 text-sm font-bold">For the office only. The person does not see this part.</p>}
          <form action={setSubmissionStatus} className="mt-3 flex flex-wrap items-end gap-2">
            <input type="hidden" name="id" value={r.id} />
            <select name="status" defaultValue={r.status} className="input w-auto" aria-label="Status"><option>new</option><option>contacted</option><option>done</option></select>
            {role && (
              <>
                <input type="hidden" name="approval_was" value={approval} />
                <select name="approval" defaultValue={approval} className="input w-auto" aria-label="Decision">{APPROVALS.map((a) => <option key={a} value={a}>{APPROVAL_LABEL[a]}</option>)}</select>
              </>
            )}
            <input name="notes" defaultValue={r.notes ?? ""} placeholder={re ? "Notes for the office" : "Internal notes"} className="input flex-1" aria-label="Notes" />
            <button className={`btn ${re ? "btn-outline" : "btn-primary"}`}>{re ? "Save office note" : "Update"}</button>
          </form>
          {role && r.approval_at && <p className="mt-2 text-sm text-muted">Decision set {new Date(r.approval_at).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })}.</p>}
        </details>
        );
      })}
    </div>
  );
}
