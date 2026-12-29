import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { BUYER_FIELDS, PAYMENTS, paymentKey } from "@/lib/buyer-form";
import { GUIDE, RESULT, papers, screen, type Way } from "@/lib/buyer-screening";
import { openBuyer } from "@/lib/buyers-server";
import { dayText, manilaToday, pesos, propertyPath } from "@/lib/properties";
import { propertyByCode } from "@/lib/properties-server";
import { createAdminClient } from "@/lib/supabase/server";
import { deleteBuyer } from "../actions";

export const metadata = { title: "Buyer details", robots: { index: false } };
const HIDE = ["share_ok", "guide_ok", "co_ok", "filled_by", "payment"];

function Result({ w }: { w: Way }) { return <span className={`rounded-full px-3 py-1 text-sm font-semibold ${RESULT[w.result].tone}`}>{RESULT[w.result].text}</span>; }
function Points({ w }: { w: Way }) {
  return <ul className="mt-3 space-y-2">{w.points.map((p) => <li key={p.text} className="flex gap-2"><span aria-hidden className={`w-5 shrink-0 text-center font-extrabold ${p.ok ? "text-ok" : p.ok === false ? "text-flame-strong" : "text-warn"}`}>{p.ok ? "✓" : p.ok === false ? "✕" : "?"}</span><span><span className="sr-only">{p.ok ? "Good: " : p.ok === false ? "To fix: " : "To confirm: "}</span>{p.text}</span></li>)}</ul>;
}

/** What one buyer sent, and a quick look at which way of paying may fit. */
export default async function BuyerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user } = await requireUser(`/account/buyers/${id}`);
  const db = createAdminClient(), b = db ? await openBuyer(db, id, user.id) : null;
  if (!b) notFound();
  const a = b.answers;
  if (!a) return <p className="card max-w-3xl p-5 font-bold">These details can no longer be opened. Please ask the buyer to send the form again.</p>;
  const p = b.property ? await propertyByCode(b.property) : null;
  const s = screen(a, manilaToday(), p?.offer === "sale" ? Number(p.price) || null : null), chosen = paymentKey(a.payment);
  const main = s.ways.find((w) => w.key === chosen), rest = s.ways.filter((w) => w !== main);
  const groups = BUYER_FIELDS.reduce<{ title: string; rows: [string, string][] }[]>((g, f) => {
    if (f.section) g.push({ title: f.section, rows: [] });
    const v = a[f.name];
    if (v && !HIDE.includes(f.name)) g[g.length - 1].rows.push([f.label, f.money ? pesos(Number(v)) : f.type === "date" ? dayText(v) : v]);
    return g;
  }, []).filter((g) => g.rows.length);
  return (
    <div className="max-w-3xl space-y-5" data-buyer-page>
      <Link href="/account/buyers" className="inline-flex min-h-11 items-center font-bold text-primary underline">My buyers</Link>
      <div><h1 className="text-3xl font-extrabold text-primary [overflow-wrap:anywhere]">{a.name}</h1>
        <p className="mt-1 text-muted">{b.reference} · sent {dayText(manilaToday(new Date(b.at)))}{b.filledBy === "partner" ? " · filled in with the partner" : ""}</p>
        {p && <p className="mt-1"><Link href={propertyPath(p.code)} className="font-bold text-primary underline">{p.title}</Link></p>}
        <div className="mt-3 flex flex-wrap gap-2"><a href={`tel:${a.mobile}`} className="btn btn-primary min-h-12">Call</a><a href={`sms:${a.mobile}`} className="btn btn-outline min-h-12">Text</a><a href={`mailto:${a.email}`} className="btn btn-outline min-h-12">Email</a></div></div>

      <section className="card p-4 sm:p-5" aria-labelledby="fit" data-fit={main?.result ?? "unsure"}>
        <p className="text-sm font-bold text-muted">{main ? "They want to pay by" : "They are not sure how to pay yet"}</p>
        <h2 id="fit" className="flex flex-wrap items-center gap-2 text-xl font-extrabold text-primary">{main ? PAYMENTS[main.key] : "Compare the ways below"}{main && <Result w={main} />}</h2>
        {main && <Points w={main} />}
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4"><div><dt className="text-sm text-muted">Total monthly income</dt><dd className="text-xl font-extrabold">{pesos(s.total)}</dd></div><div><dt className="text-sm text-muted">Payment that fits the 35% guide</dt><dd className="text-xl font-extrabold">{pesos(s.room)}</dd></div></dl>
        <p className="mt-3 text-sm text-muted">{s.each !== null && s.loan ? `Monthly payment estimated on a loan of ${pesos(Math.round(s.loan))} for ${s.years} years at a sample 7% a year. ` : ""}The limit is 35% of income, less their other loan payments.</p>
      </section>
      <section aria-labelledby="other"><h2 id="other" className="text-xl font-extrabold text-primary">{main ? "Other ways to pay" : "Ways to pay"}</h2>
        <div className="mt-3 space-y-2">{rest.map((w) => <details key={w.key} className="card p-4" data-way={w.key}><summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 font-bold">{PAYMENTS[w.key]}<Result w={w} /></summary><Points w={w} /></details>)}</div></section>
      <p className="rounded-2xl bg-warn-soft p-4 text-[15px]"><b>A guide only, not an approval.</b> The rules were looked up on {GUIDE.on} and can change. Confirm them with the Pag-IBIG Fund, the bank or the developer before you promise anything.</p>
      <section className="card p-4 sm:p-5" aria-labelledby="papers"><h2 id="papers" className="text-xl font-extrabold text-primary">What they should prepare</h2><ul className="mt-2 list-disc space-y-1 pl-5">{papers(chosen, a.work).map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="mt-2 text-sm text-muted">The usual papers. The lender gives the final list. Ask to see them in person, not in chat.</p></section>
      <section className="card p-4 sm:p-5" aria-label="Answers">{groups.map((g) => <div key={g.title} className="mb-4 last:mb-0"><h2 className="font-extrabold text-primary">{g.title}</h2><dl className="mt-1 divide-y divide-line">{g.rows.map(([k, v]) => <div key={k} className="grid gap-x-4 py-2 sm:grid-cols-[15rem_1fr]"><dt className="text-sm text-muted">{k}</dt><dd className="font-semibold [overflow-wrap:anywhere]">{v}</dd></div>)}</dl></div>)}</section>
      <div className="space-y-2"><a href={`/account/buyers/${b.id}/form`} target="_blank" className="btn btn-primary min-h-12 w-full sm:w-auto">Print the Buyer&apos;s Application Form</a>
        <p className="text-sm text-muted">Filled in with these answers. The TIN, photo and signature are left blank for the buyer to complete by hand.</p></div>
      <details className="rounded-2xl bg-bg-soft p-4"><summary className="flex min-h-11 cursor-pointer items-center font-bold">Delete these details</summary>
        <p className="mt-1 text-[15px]">Use this when the buyer asks, or when you no longer need them. The request and its reference number stay. This can&apos;t be undone. Without it, they are deleted on {dayText(b.deleteOn)}.</p>
        <form action={deleteBuyer} className="mt-3"><input type="hidden" name="buyer" value={b.id} /><button className="btn btn-outline min-h-12 w-full sm:w-auto">Delete now</button></form></details>
    </div>
  );
}
