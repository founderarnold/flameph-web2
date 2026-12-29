import Link from "next/link";
import { dayText, manilaToday, partnerReady } from "@/lib/properties";
import { getPartner } from "@/lib/properties-server";
import type { Agreement } from "@/lib/property-referral-server";
import { KIND_LABEL, ROLE_NOTES, postRule, type PartnerKind, type PartnerRole } from "@/lib/real-estate-roles";

/** Commissions, role and posting rule for one kind of real estate user (owner's rules, 28 Dec 2026). */
function Notes({ kind, agreement, rule }: { kind: PartnerKind; agreement?: Agreement | null; rule?: string }) {
  return (
    <dl className="mt-3 space-y-3 text-[15px]">
      {ROLE_NOTES[kind].notes.map((n) => (
        <div key={n.title}><dt className="font-extrabold">{n.title}</dt><dd>{n.text}
          {kind === "affiliate" && n.title.startsWith("Commissions") && agreement !== undefined && (agreement
            ? <Link href="/account/referrals/agreement" prefetch={false} target="_blank" className="flex min-h-11 items-center font-bold text-primary underline" data-agreement-link>Read the affiliate marketing agreement (PDF, posted {dayText(agreement.on)})</Link>
            : <span className="mt-1 block font-semibold" data-agreement-pending>The agreement is not posted yet. It will show here.</span>)}
        </dd></div>
      ))}
      {rule && <div><dt className="font-extrabold">When you post</dt><dd>{rule}</dd></div>}
    </dl>
  );
}

/** For an approved partner: only the notes that apply to them. */
export async function MyRoleNotes({ role, agreement }: { role: PartnerRole; agreement: Agreement | null }) {
  const partner = await getPartner();
  return (
    <section aria-labelledby="my-role" className="card p-4 sm:p-5" data-my-role={role.kind}>
      <p className="text-sm font-bold text-muted">You are</p>
      <h2 id="my-role" className="text-xl font-extrabold text-primary">{role.title ?? KIND_LABEL[role.kind]}</h2>
      {role.kind === "accredited" && <p className="text-sm text-muted">{role.title ? KIND_LABEL.accredited : ""}{role.title && role.team ? " · " : ""}{role.team ?? ""}</p>}
      {role.code && <p className="mt-2 rounded-xl bg-bg-soft px-3 py-2" data-my-code>{role.kind === "accredited" ? "Your Mapiles agent code" : "Invited by Mapiles agent code"}: <b>{role.code}</b></p>}
      <p className="mt-1">{ROLE_NOTES[role.kind].who}</p>
      <Notes kind={role.kind} agreement={agreement} rule={postRule(partnerReady(partner, manilaToday()) ? partner : null)} />
      {role.kind === "affiliate" && <p className="mt-3 text-sm text-muted">Signed an accreditation agreement with Mapiles since you applied? <Link href="/real-estate-for-msmes/referral-partner?as=accredited#apply" className="inline-flex min-h-11 items-center font-semibold text-primary underline">Tell us</Link></p>}
    </section>
  );
}

/** For anyone still deciding: both kinds side by side. */
export async function BothRoles() {
  const partner = await getPartner();
  return (
    <div data-both-roles>
      <div className="grid gap-4 lg:grid-cols-2">
        {(["accredited", "affiliate"] as const).map((k) => (
          <article key={k} className="card p-5"><h3 className="text-xl font-extrabold text-primary">{KIND_LABEL[k]}</h3><p className="mt-1 text-muted">{ROLE_NOTES[k].who.replace(/^You/, "Someone who")}</p><Notes kind={k} /></article>
        ))}
      </div>
      <p className="mt-4 rounded-2xl bg-bg-soft p-4 text-[15px]"><b>Both:</b> {postRule(partnerReady(partner, manilaToday()) ? partner : null)}</p>
    </div>
  );
}
