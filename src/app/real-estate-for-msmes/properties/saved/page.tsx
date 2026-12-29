import Link from "next/link";
import { PropertyCard } from "@/components/real-estate/PropertyCard";
import { RealEstateDisclaimer } from "@/components/real-estate/RealEstateDisclaimer";
import { RealEstateNav } from "@/components/real-estate/RealEstateNav";
import { SavedList } from "@/components/real-estate/SavedList";
import { Section } from "@/components/ui";
import { PROPERTIES_PATH } from "@/lib/properties";
import { liveProperties } from "@/lib/properties-server";
import { SAVED_MAX, codes } from "@/lib/property-saved";

export const metadata = { title: "Saved Properties", robots: { index: false } };

export default async function SavedPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  // The list is on the phone, so the phone asks for its own properties and not for all of them.
  const [sp, all] = await Promise.all([searchParams, liveProperties()]);
  const asked = typeof sp.p === "string" ? codes(sp.p.split(","), SAVED_MAX) : null, live = all.filter((p) => asked?.includes(p.code));
  return (
    <>
      <RealEstateNav />
      <Section>
        <Link href={PROPERTIES_PATH} className="inline-flex min-h-11 items-center font-bold text-primary underline">All properties</Link>
        <h1 className="mb-5 mt-1 text-3xl font-extrabold text-primary">Saved properties</h1>
        <SavedList asked={asked} live={live.map((p) => ({ code: p.code, title: p.title, card: <PropertyCard p={p} /> }))} />
      </Section>
      <Section className="!pt-0"><RealEstateDisclaimer /></Section>
    </>
  );
}
