import Link from "next/link";
import { PropertyCard } from "@/components/real-estate/PropertyCard";
import { RealEstateDisclaimer } from "@/components/real-estate/RealEstateDisclaimer";
import { RealEstateNav } from "@/components/real-estate/RealEstateNav";
import { SavedList } from "@/components/real-estate/SavedList";
import { Section } from "@/components/ui";
import { PROPERTIES_PATH } from "@/lib/properties";
import { liveProperties } from "@/lib/properties-server";

export const metadata = { title: "Saved Properties", robots: { index: false } };

export default async function SavedPage() {
  const live = await liveProperties();
  return (
    <>
      <RealEstateNav />
      <Section>
        <Link href={PROPERTIES_PATH} className="inline-flex min-h-11 items-center font-bold text-primary underline">All properties</Link>
        <h1 className="mb-5 mt-1 text-3xl font-extrabold text-primary">Saved properties</h1>
        <SavedList live={live.map((p) => ({ code: p.code, title: p.title, card: <PropertyCard p={p} /> }))} />
      </Section>
      <Section className="!pt-0"><RealEstateDisclaimer /></Section>
    </>
  );
}
