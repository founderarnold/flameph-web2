"use client";
import Link from "next/link";
import { useState } from "react";
import { EARNING_NOTES, JOIN_REASONS, JOIN_TIPS, POSITIONS, ownEstimate, positionOf } from "@/lib/real-estate-positions";

const peso = (n: number) => `₱${n.toLocaleString("en-PH")}`;
const More = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <details className="group border-t border-line"><summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 py-2 font-extrabold text-primary">{title}<span aria-hidden className="shrink-0 text-2xl group-open:rotate-45">+</span></summary><div className="pb-4">{children}</div></details>
);

/** The visitor's own numbers only: nothing is filled in, so the page never suggests a rate or an income. */
function Estimate() {
  const [v, setV] = useState({ price: "", rate: "", sales: "" });
  const total = ownEstimate(v.price, v.rate, v.sales);
  const box = (k: keyof typeof v, label: string, placeholder: string) => (
    <label className="label block">{label}<input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} inputMode={k === "rate" ? "decimal" : "numeric"} placeholder={placeholder} className="input mt-1 min-h-12 w-full text-base font-normal" /></label>
  );
  return (
    <div className="mt-4 rounded-xl bg-bg-soft p-4" data-own-estimate>
      <p className="font-extrabold">Try it with your own numbers</p>
      <p className="mt-1 text-[15px] text-muted">Ask Mapiles Realty for the rate in the agreement, then type it here.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">{box("price", "Property price", "In pesos")}{box("rate", "Your rate (%)", "From the agreement")}{box("sales", "Completed sales", "How many")}</div>
      <p role="status" className="mt-3">{total === null ? <span className="text-muted">Fill in all three to see the total.</span> : <>Total before taxes and costs: <b className="text-xl tabular-nums text-primary">{peso(total)}</b></>}</p>
      <p className="mt-1 text-sm text-muted">This is only arithmetic. It is not an offer or a promise of income.</p>
    </div>
  );
}

/** Choose a position, see what the work is, then continue to the right place. `start`: a position already chosen in the link. */
export function JoinMapiles({ signUp, partnerSignUp, start }: { signUp: string; partnerSignUp: string; start?: string }) {
  const [key, setKey] = useState(positionOf(start)?.key ?? "");
  const p = positionOf(key);
  return (
    <>
      <label className="label mt-4 block" htmlFor="join-position">Which position interests you?</label>
      <select id="join-position" value={key} onChange={(e) => setKey(e.target.value)} className="input mt-1 min-h-12 w-full text-base sm:max-w-sm">
        <option value="">Choose a position</option>{POSITIONS.map((x) => <option key={x.key} value={x.key}>{x.title}</option>)}
      </select>
      <div aria-live="polite">
        {p ? (
          <div className="mt-4" data-position={p.key}>
            <h3 className="text-lg font-extrabold">{p.title}</h3>
            <p>{p.short}</p>
            <p className="mt-3 font-extrabold">What you do</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">{p.does.map((d) => <li key={d}>{d}</li>)}</ul>
            <p className="mt-3"><b>How you earn:</b> {p.earns}</p>
            <p className="mt-3">{p.fits}</p>
            <p className="mt-4 rounded-xl bg-primary-soft p-3" data-mapiles-choice>On the Mapiles form, find <b>Position Applied For</b> and choose <b>{p.mapiles}</b>. That is their name for {p.title}.</p>
          </div>
        ) : <ul className="mt-3 space-y-2">{POSITIONS.map((x) => <li key={x.key}><b>{x.title}:</b> {x.short}</li>)}</ul>}
      </div>
      <a href={signUp} target="_blank" rel="noopener" className="btn btn-flame mt-4 min-h-12 w-full sm:w-auto">{p ? `Apply as ${p.title} ↗` : "Sign up with Mapiles Realty ↗"}</a>
      <p className="mt-2 text-sm text-muted">Opens mapiles.ai. Their team reviews your application and explains the accreditation agreement.</p>
      <p className="mt-1">Already signed the agreement? <Link href={partnerSignUp} className="inline-flex min-h-11 items-center font-bold text-primary underline">Do your FLAME PH partner sign-up</Link></p>
      <div className="mt-4">
        <More title="Why join through Mapiles and FLAME PH"><dl className="space-y-3">{JOIN_REASONS.map((r) => <div key={r.title}><dt className="font-bold">{r.title}</dt><dd className="text-muted">{r.text}</dd></div>)}</dl></More>
        <More title="What you can earn"><ul className="list-disc space-y-2 pl-5">{EARNING_NOTES.map((t) => <li key={t}>{t}</li>)}</ul><Estimate /></More>
        <More title="Tips for a good start"><ol className="list-decimal space-y-2 pl-5">{JOIN_TIPS.map((t) => <li key={t}>{t}</li>)}</ol></More>
      </div>
    </>
  );
}
