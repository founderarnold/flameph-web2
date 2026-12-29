import Link from "next/link";
import { PropertyCard } from "@/components/real-estate/PropertyCard";
import { RealEstateDisclaimer } from "@/components/real-estate/RealEstateDisclaimer";
import { RealEstateNav } from "@/components/real-estate/RealEstateNav";
import { SavedLink } from "@/components/real-estate/SaveProperty";
import { PageHero, Section } from "@/components/ui";
import { meta } from "@/lib/meta";
import { sharedMeta } from "@/lib/real-estate-share-meta";
import { ListPager } from "@/components/real-estate/ListPager";
import { PartnerTools } from "@/components/real-estate/PartnerTools";
import { OFFERS, PROPERTIES_PATH, kindText, listHref, matches, pageOf, readFilter } from "@/lib/properties";
import { liveProperties } from "@/lib/properties-server";
import { PROPERTY_FORM_PATH } from "@/lib/real-estate-links";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const base = await sharedMeta(meta("Properties for MSMEs", "Shops, offices, warehouses, lots and homes from Mapiles Realty Corporate H. See the photos and ask in chat.", PROPERTIES_PATH, "/real-estate/share/need-property.jpg"), PROPERTIES_PATH, await searchParams);
  // An empty list has nothing for search engines yet.
  return (await liveProperties()).length ? base : { ...base, robots: { index: false } };
}

const BUDGETS = { lease: [10000, 25000, 50000, 100000], sale: [1000000, 3000000, 5000000, 10000000] };

export default async function PropertiesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, all] = await Promise.all([searchParams, liveProperties()]);
  const f = readFilter(sp);
  const found = all.filter((p) => matches(p, f));
  const types = [...new Set(all.map(kindText))].sort();
  const provinces = [...new Set(all.map((p) => p.province))].sort();
  const filtered = Boolean(f.q || f.type || f.offer || f.province || f.max);
  const { items, at, pages } = pageOf(found, sp.page);
  const budgets = f.offer ? BUDGETS[f.offer] : [...BUDGETS.lease, ...BUDGETS.sale];
  return (
    <>
      <RealEstateNav />
      <PageHero fil="Mapiles Realty Corporate H" title="Properties for Your Business" path={PROPERTIES_PATH}
        intro="See the photos and details, then ask your question in chat. Looking is free and needs no account." />
      <Section>
        {all.length === 0 ? (
          <div className="card mx-auto max-w-2xl p-6 text-center" data-no-properties>
            <h2 className="text-2xl font-extrabold text-primary">No properties are posted yet</h2>
            <p className="mt-2 text-muted">Tell us what you need and Mapiles Realty Corporate H will look for it.</p>
            <Link href={PROPERTY_FORM_PATH} className="btn btn-primary mt-4 min-h-12 w-full sm:w-auto">Tell us what you need</Link>
          </div>
        ) : (
          <>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><SavedLink /><PartnerTools /></div>
            <form className="card grid grid-cols-2 gap-3 p-4 lg:grid-cols-6 lg:items-end" aria-label="Narrow the list" data-property-filter>
              <label className="label col-span-2">Town, project or developer
                <input name="q" type="search" enterKeyHint="search" maxLength={80} defaultValue={f.q} placeholder="Example: Angeles" className="input mt-1 min-h-11 text-base" /></label>
              <label className="label">Lease or buy
                <select name="offer" defaultValue={f.offer} className="input mt-1 min-h-11 text-base"><option value="">Both</option>{Object.entries(OFFERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label className="label">Kind of property
                <select name="type" defaultValue={f.type} className="input mt-1 min-h-11 text-base"><option value="">All kinds</option>{types.map((t) => <option key={t}>{t}</option>)}</select></label>
              <label className="label">Province
                <select name="province" defaultValue={f.province} className="input mt-1 min-h-11 text-base"><option value="">All provinces</option>{provinces.map((t) => <option key={t}>{t}</option>)}</select></label>
              <label className="label">Budget up to
                <select name="max" defaultValue={f.max && budgets.includes(f.max) ? f.max : ""} className="input mt-1 min-h-11 text-base"><option value="">Any price</option>{budgets.map((b) => <option key={b} value={b}>₱{b.toLocaleString("en-PH")}</option>)}</select></label>
              <button className="btn btn-primary col-span-2 min-h-12 lg:col-span-6 lg:justify-self-start lg:px-10">Show properties</button>
            </form>
            <p className="mt-5 font-bold" role="status">{found.length === 1 ? "1 property" : `${found.length.toLocaleString("en-PH")} properties`}{pages > 1 && `, page ${at} of ${pages}`}{filtered && <> · <Link href={PROPERTIES_PATH} className="inline-flex min-h-11 items-center text-primary underline">Show all {all.length.toLocaleString("en-PH")}</Link></>}</p>
            {found.length > 0 ? (
              <><ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{items.map((p) => <li key={p.code}><PropertyCard p={p} /></li>)}</ul>
                <ListPager at={at} pages={pages} href={(n) => listHref(f, n)} /></>
            ) : (
              <div className="card mt-3 p-5">
                <p className="font-bold">Nothing posted matches that yet.</p>
                <p className="mt-1 text-muted">Tell us what you need and Mapiles Realty Corporate H will look for it.</p>
                <Link href={PROPERTY_FORM_PATH} className="btn btn-primary mt-4 min-h-12 w-full sm:w-auto">Tell us what you need</Link>
              </div>
            )}
          </>
        )}
      </Section>
      <Section className="!pt-0"><RealEstateDisclaimer /></Section>
    </>
  );
}
