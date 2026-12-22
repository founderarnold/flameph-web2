import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { compareRows, formatValue, labelFor } from "@/lib/calculator-results";
import { loadSharedResult } from "@/lib/calculator-results-server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await loadSharedResult((await params).id);
  if (!r) return { title: "Shared result", robots: { index: false } };
  const title = `${r.title} · ${r.calculatorTitle}`;
  const description = "A FLAME PH member's business calculator result. Free calculators for Filipino MSMEs.";
  const image = `/calc/r/${r.id}/opengraph-image`;
  return { title, description, robots: { index: false }, openGraph: { title, description, images: [image] }, twitter: { card: "summary_large_image", images: [image] } };
}

/**
 * A calculator result its owner shared (Calculators Plus, 0062). Open to anyone with the link, not indexed. Shows the
 * result's name, the calculator and its numbers; never who shared it. The owner can stop sharing at any time.
 */
export default async function SharedResult({ params }: Props) {
  const r = await loadSharedResult((await params).id);
  if (!r) notFound();
  const rows = compareRows([r]);
  const inputs = Object.entries(r.inputs);
  return (
    <div className="container-x max-w-2xl py-8">
      <p className="text-sm font-bold uppercase text-flame-strong">FLAME PH · {r.calculatorTitle}</p>
      <h1 className="mt-1 text-3xl font-extrabold text-primary">{r.title}</h1>
      <p className="mt-1 text-muted">Shared by a FLAME PH member on {new Date(r.created_at).toLocaleDateString("en-PH", { dateStyle: "medium" })}.</p>
      <section className="card mt-5 overflow-x-auto" data-shared-result>
        <table className="w-full text-left text-[15px]">
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-line last:border-0">
                <th scope="row" className="px-4 py-3 font-semibold">{row.label}</th>
                <td className="px-4 py-3 text-right text-lg font-extrabold tabular-nums">{row.values[0]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {inputs.length > 0 && (
        <details className="card mt-3 p-4">
          <summary className="min-h-8 cursor-pointer font-bold">Numbers used</summary>
          <ul className="mt-2 space-y-1 text-[15px]">
            {inputs.map(([k, v]) => <li key={k}><span className="text-muted">{labelFor(k)}:</span> <b>{formatValue(k, v)}</b></li>)}
          </ul>
        </details>
      )}
      <p className="mt-3 text-sm text-muted">Estimates only, for planning. Not tax, legal or accounting advice.</p>
      <section className="card mt-6 border-primary bg-primary-soft p-5">
        <h2 className="text-xl font-extrabold text-primary">Try it for your own business</h2>
        <p className="mt-1 text-muted">15 free business calculators for FLAME PH members: pricing, break-even, ROI, cash flow, payroll and more.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Link href={`/business-calculators?calc=${r.calculator}`} className="btn btn-primary">Open the calculator</Link>
          <Link href="/join" className="btn btn-outline">Join FLAME PH free</Link>
        </div>
      </section>
    </div>
  );
}
