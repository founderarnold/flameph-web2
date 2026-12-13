import Link from "next/link";
import { FORMS } from "@/lib/forms";
import { SIGNUP_FORMS, signupStatusOf, type MySignup, type SignupKey } from "@/lib/role-signups";

const TONE = { warn: "bg-warn-soft text-warn", info: "bg-primary-soft text-primary", ok: "bg-ok-soft text-ok", bad: "bg-danger-soft text-danger" } as const;
const when = (iso: string) => new Date(iso).toLocaleDateString("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });

/**
 * "Your sign-up" on a role dashboard: the member's own sign-ups for this group (form, date, status in plain words and
 * what they told us), or, when there is none, where to sign up. Read only; the team updates the status, and sets
 * Approved or Not approved, in Admin > Form inbox.
 */
export function MySignups({ group, signups }: { group: SignupKey; signups: MySignup[] }) {
  const mine = signups.filter((s) => s.keys.includes(group));
  return (
    <section aria-labelledby="signup-h" className="card space-y-3 p-4" data-signups={mine.length}>
      <h2 id="signup-h" className="text-lg font-bold">Your sign-up</h2>
      {mine.length === 0 ? (
        <>
          <p className="text-sm text-muted">We have no sign-up from this account yet. Sign up below; this dashboard then shows its status. If you signed up before you had an account, use the same email address and confirm it.</p>
          <ul className="space-y-2">
            {SIGNUP_FORMS[group].map((f) => (
              <li key={f.href}><Link href={f.href} className="btn btn-primary min-h-11 w-full sm:w-auto">{f.label}</Link></li>
            ))}
          </ul>
        </>
      ) : (
        <ul className="space-y-3">
          {mine.map((s) => {
            const st = signupStatusOf(s);
            return (
              <li key={s.id} className="rounded-xl border border-line p-3" data-signup-status={st.key}>
                <p className="font-semibold">{FORMS[s.type]?.title ?? "Sign-up"}</p>
                <p className="text-sm text-muted">Sent {when(s.created_at)}</p>
                <p className={`mt-2 inline-block rounded-full px-3 py-1 text-sm font-semibold ${TONE[st.tone]}`}>{st.text}</p>
                {st.key === "not_approved" && <p className="mt-1 text-sm text-muted">You can send an updated sign-up anytime (link below).</p>}
                {s.details.length > 0 && (
                  <dl className="mt-2 grid gap-1 text-sm">
                    {s.details.map(([k, v]) => <div key={k}><dt className="inline font-semibold">{k}: </dt><dd className="inline whitespace-pre-line text-muted">{v}</dd></div>)}
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {mine.length > 0 && (
        <p className="text-sm text-muted">Something changed? <Link href={SIGNUP_FORMS[group][0].href} className="font-semibold text-primary underline">Send an updated sign-up</Link>. Our team reads the newest one.</p>
      )}
    </section>
  );
}

/** Small number tiles at the top of a dashboard. */
export function Stats({ items }: { items: { label: string; value: number | string; href?: string }[] }) {
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="At a glance">
      {items.map((s) => {
        const body = <><span className="block text-2xl font-extrabold text-primary">{s.value}</span><span className="block text-sm text-muted">{s.label}</span></>;
        return <li key={s.label}>{s.href ? <Link href={s.href} className="card block min-h-11 p-3 hover:border-primary">{body}</Link> : <div className="card p-3">{body}</div>}</li>;
      })}
    </ul>
  );
}

/** A plain list of links with a line under each. */
export function LinkList({ title, id, links }: { title: string; id: string; links: { href: string; label: string; text?: string }[] }) {
  return (
    <section aria-labelledby={id} className="card p-4">
      <h2 id={id} className="text-lg font-bold">{title}</h2>
      <ul className="mt-1 divide-y divide-line">
        {links.map((l) => (
          <li key={l.href}><Link href={l.href} className="flex min-h-11 flex-col justify-center py-2"><span className="font-semibold text-primary hover:underline">{l.label}</span>{l.text && <span className="text-sm text-muted">{l.text}</span>}</Link></li>
        ))}
      </ul>
    </section>
  );
}
