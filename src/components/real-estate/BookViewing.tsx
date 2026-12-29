"use client";
import Link from "next/link";
import { startTransition, useActionState } from "react";
import { bookViewing } from "@/app/account/viewings/actions";
import { AHEAD_DAYS, BUYER_TIPS, HOST_TEAM, PARTS, TEXT_MAX, type Part } from "@/lib/viewings";
import { useReferrer } from "./useReferrer";

/** Pick a day to see a property (0087). The person who shows it confirms, offers another day, or says no. */
export function BookViewing({ code, signedIn, host, first, last, mobile }: { code: string; signedIn: boolean; host: string; first: string; last: string; mobile: string }) {
  const [state, action, sending] = useActionState(bookViewing, null);
  const referrer = useReferrer();
  const who = (referrer?.name ?? host).replace(/\.$/, "");
  const next = encodeURIComponent(`/real-estate-for-msmes/properties/${code}#viewing`);
  return (
    <section className="card p-4 sm:p-5" aria-labelledby="viewing-title" data-book-viewing>
      <h2 id="viewing-title" className="text-xl font-extrabold text-primary">Book a viewing</h2>
      <p className="mt-1 text-[15px]">Pick a day to see it. <b>{who}</b> confirms the time and where to meet.</p>
      {signedIn ? (
        // Sent by hand: React empties a form after its action, and nobody should type everything again after one mistake.
        <form action={action} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} className="mt-3 space-y-3">
          <input type="hidden" name="property" value={code} /><input type="hidden" name="by" value={referrer?.code ?? ""} />
          <label className="label block">Day<input type="date" name="day" required min={first} max={last} className="input mt-1 min-h-12 w-full text-base font-normal" /></label>
          <fieldset><legend className="label">Time of day</legend>
            <div className="mt-1 grid gap-2">{(Object.keys(PARTS) as Part[]).map((k) => <label key={k} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line px-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft"><input type="radio" name="part" value={k} required className="h-5 w-5" />{PARTS[k]}</label>)}</div></fieldset>
          <label className="label block">Your mobile number<input name="mobile" type="tel" inputMode="tel" autoComplete="tel" required maxLength={20} defaultValue={mobile} pattern="(\+?63|0)[ .\-]?9([ .\-]?[0-9]){9}" title="A Philippine mobile number, like 0917 123 4567" placeholder="0917 123 4567" className="input mt-1 min-h-12 w-full text-base font-normal" /></label>
          <label className="label block">Note (optional)<textarea name="note" rows={2} maxLength={TEXT_MAX} placeholder="Example: We are two, and we need parking." className="input mt-1 w-full text-base font-normal" /></label>
          <label className="flex min-h-11 items-start gap-2 text-[15px]"><input type="checkbox" name="agreed" value="yes" required className="mt-0.5 h-5 w-5 shrink-0" /><span>{who}{who === HOST_TEAM ? "" : ", or the FLAME PH real estate team if they are not available,"} may see my name, mobile number and note, only to arrange this viewing.</span></label>
          {state?.error && <p role="alert" className="font-semibold text-danger">{state.error} {/My viewings/.test(state.error) && <Link href="/account/viewings" className="underline">My viewings</Link>}</p>}
          <button disabled={sending} aria-busy={sending || undefined} className="btn btn-primary min-h-12 w-full">{sending ? <><span className="btn-spinner" aria-hidden /> Sending…</> : "Ask for this day"}</button>
        </form>
      ) : (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Link href={`/join?next=${next}`} className="btn btn-primary min-h-12">Join free to book</Link>
          <Link href={`/login?next=${next}`} className="btn btn-outline min-h-12">Log in to book</Link>
        </div>
      )}
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted">{[`You can book from tomorrow up to ${AHEAD_DAYS} days ahead.`, ...BUYER_TIPS].map((t) => <li key={t}>{t}</li>)}</ul>
    </section>
  );
}
