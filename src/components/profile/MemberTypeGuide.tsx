import Link from "next/link";
import { MEMBER_TYPES, type MemberType } from "@/lib/investor";
import { MEMBER_TYPE_GUIDES } from "@/lib/member-type-guides";

/** "Where to start" for the member's profile type: connect locally, grow nationally, thrive globally. */
export function MemberTypeGuide({ type }: { type: MemberType }) {
  const g = MEMBER_TYPE_GUIDES[type];
  return (
    <section id="guide" aria-labelledby="guide-h" className="card mt-6 scroll-mt-24 space-y-3 p-5">
      <p className="text-xs font-bold uppercase tracking-wide text-muted">For: {MEMBER_TYPES[type].label}</p>
      <h2 id="guide-h" className="text-lg font-extrabold">{g.title}</h2>
      <p className="text-sm text-muted">{g.intro}</p>
      <ol className="grid gap-2">
        {g.steps.map((s, i) => (
          <li key={s.href}>
            <Link href={s.href} className="flex min-h-12 items-center gap-3 rounded-xl border border-line px-3 py-2 hover:border-primary hover:bg-primary-soft">
              <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-white">{i + 1}</span>
              <span><span className="block font-semibold">{s.label}</span><span className="block text-sm text-muted">{s.why}</span></span>
            </Link>
          </li>
        ))}
      </ol>
      {g.note && <p className="rounded-xl bg-bg-soft p-3 text-sm">{g.note}</p>}
    </section>
  );
}
