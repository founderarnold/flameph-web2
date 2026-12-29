import Image from "next/image";
import Link from "next/link";
import { RealEstateDisclaimer } from "@/components/real-estate/RealEstateDisclaimer";
import { RealEstateNav } from "@/components/real-estate/RealEstateNav";
import { RealEstateShare } from "@/components/real-estate/RealEstateShare";
import { Section } from "@/components/ui";
import { mediaUrl } from "@/lib/content";
import { PROPERTIES_PATH, dayText, priceText, propertyFacts, propertyPath, placeText, OFFERS } from "@/lib/properties";
import { getPartner, liveProperties } from "@/lib/properties-server";
import { SAVED_PATH, compareCodes, compareHref, compareRows } from "@/lib/property-saved";
import { captionNote } from "@/lib/real-estate-roles";

export const metadata = { title: "Compare Properties", robots: { index: false } };

/** Two or three properties side by side. Phones: each question on its own line, with the answers in columns under it. */
export default async function ComparePage({ searchParams }: { searchParams: Promise<{ p?: string | string[] }> }) {
  const [sp, live, partner] = await Promise.all([searchParams, liveProperties(), getPartner()]);
  const asked = compareCodes(sp.p), list = asked.flatMap((c) => live.find((p) => p.code === c) ?? []);
  const rows = compareRows(list.map((p) => [["Lease or buy", OFFERS[p.offer]], ["Price", priceText(p)], ["Place", placeText(p)], ...propertyFacts(p), ...(p.checked_on ? [["Last checked", dayText(p.checked_on)] as [string, string]] : [])]));
  const cols = list.length === 3 ? "grid-cols-3" : "grid-cols-2";
  return (
    <>
      <RealEstateNav />
      <Section>
        <Link href={SAVED_PATH} className="inline-flex min-h-11 items-center font-bold text-primary underline">Saved properties</Link>
        <h1 className="mt-1 text-3xl font-extrabold text-primary">Compare properties</h1>
        {list.length < 2 ? (
          <div className="card mx-auto mt-5 max-w-2xl p-6 text-center" data-compare-empty><p className="text-lg font-bold">Choose at least 2 properties that are still available.</p>
            <Link href={PROPERTIES_PATH} className="btn btn-primary mt-4 min-h-12 w-full sm:w-auto">See the properties</Link></div>
        ) : (
          <div className="mt-5 max-w-5xl" data-compare-table>
            <div className={`grid gap-2 sm:gap-4 ${cols}`}>
              {list.map((p) => { const photo = mediaUrl(p.photos[0]); return (
                <Link key={p.code} href={propertyPath(p.code)} className="min-w-0 font-bold text-primary underline"><span className="relative mb-2 block aspect-[4/3] overflow-hidden rounded-xl bg-bg-soft">{photo && <Image src={photo} alt="" fill sizes="(min-width: 1024px) 320px, 45vw" className="object-cover" />}</span>
                  <span className="block text-sm leading-snug [overflow-wrap:anywhere] sm:text-lg">{p.title}</span></Link>); })}
            </div>
            <dl className="mt-3 divide-y divide-line border-y border-line">
              {rows.map((r) => (
                <div key={r.label} className="py-3"><dt className="text-sm text-muted">{r.label}{r.same ? " (same)" : ""}</dt>
                  <div className={`mt-1 grid gap-2 sm:gap-4 ${cols}`}>{r.values.map((v, i) => <dd key={list[i].code} className={`min-w-0 text-[15px] [overflow-wrap:anywhere] ${r.same || v === "Not stated" ? "text-muted" : "font-semibold"}`}><span className="sr-only">{list[i].title}: </span>{v}</dd>)}</div></div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-muted">Prices and details may change. Ask before you decide.</p>
            <div className="mt-4 max-w-sm"><RealEstateShare path={compareHref(list.map((p) => p.code))} tag={null} title="Compare these properties" heading="Share this comparison" className="btn btn-outline min-h-12 w-full"
              captions={(["tl", "en"] as const).map((lang) => ({ lang, text: `${lang === "tl" ? "Paghambingin ang mga property na ito:" : "Compare these properties:"}\n${list.map((p) => `• ${p.title}, ${priceText(p)}`).join("\n")}\n\n${captionNote(partner, lang)}` }))} /></div>
          </div>
        )}
      </Section>
      <Section className="!pt-0"><RealEstateDisclaimer /></Section>
    </>
  );
}
