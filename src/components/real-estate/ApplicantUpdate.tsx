import Link from "next/link";
import { startConversation } from "@/app/account/message-actions";
import { setRealEstateStatus } from "@/app/admin/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { UPDATE_MAX, isApplication, requestGroup, requestStatus, teamUpdates } from "@/lib/property-requests";
import { QUICK_DECISIONS, REAL_ESTATE_ADMIN_SECTIONS, humanizeRealEstateField, type RealEstateAdminSection } from "@/lib/real-estate-admin";

export type ApplicantRecord = { id: string; status: string; user_id: string | null; email: string | null; mobile: string | null; answers: Record<string, unknown> };
const when = (iso: string) => new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });

/** What happened after pressing a button, including when the person was not told. */
const TOLD: Record<string, { ok: boolean; text: string; settings?: true }> = {
  sent: { ok: true, text: "Saved, and the person was told." },
  test: { ok: false, text: "Saved. They can see it on their page, but no alert was sent, because alerts for applicants are off. You got a test copy.", settings: true },
  skipped: { ok: false, text: "Saved, but no alert or email was sent to them. Check that alerts for applicants are on.", settings: true },
  preview: { ok: false, text: "Saved. This is a test website, so nobody was told." },
  same: { ok: false, text: "Nothing changed, so nothing was sent. Choose another status or write a message first." },
};
export function ToldNotice({ told, err }: { told?: string; err?: string }) {
  if (err === "save") return <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 font-semibold text-danger">That did not save. Please try again.</p>;
  const t = told ? TOLD[told] : undefined;
  return t ? <p role="status" className={`rounded-xl px-4 py-3 font-semibold ${t.ok ? "bg-ok-soft text-ok" : "bg-warn-soft"}`} data-told={told}>{t.text}{t.settings && <> <Link href="/admin/settings#phone-alerts" className="inline-flex min-h-11 items-center underline">Open Phone alerts</Link></>}</p> : null;
}

/** Decide, write to the applicant and open a chat, in one box. The same box is in Admin > Real estate and in the Form inbox. */
export function ApplicantUpdate({ section, record, me, from }: { section: RealEstateAdminSection; record: ApplicantRecord; me: string; from: "inbox" | "section" | "accreditation" }) {
  const group = requestGroup(section, record.answers), now = requestStatus(group, record.status, record.answers), sent = teamUpdates(record.answers);
  const noun = isApplication(group) ? "application" : "request";
  return (
    <section aria-label={`Update this ${noun}`} className="space-y-4 rounded-xl border-2 border-primary/30 bg-bg-soft p-4" data-applicant-update={record.id}>
      <p>They see now: <b data-they-see>{now.text}</b></p>
      <form action={setRealEstateStatus} className="space-y-3">
        <input type="hidden" name="record_id" value={record.id} /><input type="hidden" name="section" value={section} /><input type="hidden" name="from" value={from} />
        <label className="block text-sm font-bold">Message to them (optional)
          <textarea name="message" rows={3} maxLength={UPDATE_MAX} className="input mt-1 w-full text-base font-normal" placeholder={isApplication(group) ? "Example: Your orientation is on Saturday, 10 AM. Please bring a valid ID." : "Example: We found two spaces near your location. Can we call you today?"} /></label>
        <div className="grid gap-2 sm:grid-cols-2">
          {QUICK_DECISIONS[section].filter((d) => from !== "accreditation" || d.value !== "approve").map((d) => <SubmitButton key={d.value} name="decide" value={d.value} pendingText="Saving…" className={`btn min-h-12 w-full ${d.tone === "ok" ? "btn-primary" : "btn-outline"}`}>{d.label}</SubmitButton>)}
        </div>
        <p className="text-sm text-muted">Each button saves the decision, sends your message and tells them what to do next.</p>
        <details><summary className="flex min-h-11 cursor-pointer items-center font-semibold text-primary underline">Another status, or a message only</summary>
          <div className="flex flex-wrap items-end gap-2 pt-1">
            <label className="block min-w-0 flex-1 text-sm font-bold">Status
              <select name="status" defaultValue={record.status} className="input mt-1 w-full">{REAL_ESTATE_ADMIN_SECTIONS[section].statuses.map((s) => <option key={s} value={s}>{humanizeRealEstateField(s)}</option>)}</select></label>
            <SubmitButton className="btn btn-outline min-h-12">Save and send</SubmitButton>
          </div></details>
      </form>
      {record.user_id === me ? <p className="text-sm text-muted">This is your own {noun}, so there is no chat to open.</p> : record.user_id ? (
        <form action={startConversation}><input type="hidden" name="member_id" value={record.user_id} />
          <SubmitButton pendingText="Opening…" className="btn btn-outline min-h-12 w-full">Chat with this person</SubmitButton></form>
      ) : <p className="text-sm text-muted">They sent this without an account, so there is no chat. {record.mobile && <>Call <a className="font-semibold underline" href={`tel:${record.mobile}`}>{record.mobile}</a>. </>}{record.email && <>Your message goes to {record.email}.</>}</p>}
      {sent.length > 0 && <details><summary className="flex min-h-11 cursor-pointer items-center font-semibold text-primary underline">Messages sent ({sent.length})</summary>
        <ul className="space-y-2 pt-1">{sent.map((u) => <li key={u.at} className="rounded-lg bg-card p-3 text-[15px]"><span className="block text-sm text-muted">{when(u.at)}</span><span className="whitespace-pre-line [overflow-wrap:anywhere]">{u.text}</span></li>)}</ul></details>}
    </section>
  );
}
