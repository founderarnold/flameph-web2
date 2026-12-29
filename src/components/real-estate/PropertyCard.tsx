import Image from "next/image";
import Link from "next/link";
import { mediaUrl } from "@/lib/content";
import { SaveProperty } from "./SaveProperty";
import { OFFERS, kindText, placeText, priceText, propertyPath, sqm, type Property } from "@/lib/properties";

/** One property in a list. The whole card opens its page, and the heart saves it. */
export function PropertyCard({ p }: { p: Property }) {
  const photo = mediaUrl(p.photos[0]);
  const size = p.floor_sqm ? `${sqm(p.floor_sqm)} floor` : p.lot_sqm ? `${sqm(p.lot_sqm)} lot` : "";
  return (
    <div className="relative h-full"><Link href={propertyPath(p.code)} className="card flex h-full flex-col overflow-hidden hover:border-primary hover:shadow-md" data-property={p.code}>
      <span className="relative block aspect-[4/3] w-full bg-bg-soft">
        {photo && <Image src={photo} alt="" fill sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw" className="object-cover" />}
        <span className="absolute left-3 top-3 rounded-full bg-white px-3 py-1 text-sm font-bold text-primary shadow">{OFFERS[p.offer]}</span>
      </span>
      <span className="flex flex-1 flex-col p-4">
        <span className="text-xl font-extrabold text-primary">{priceText(p)}</span>
        <span className="mt-1 font-bold leading-snug [overflow-wrap:anywhere]">{p.title}</span>
        <span className="mt-1 text-sm text-muted">{placeText(p)}</span>
        <span className="mt-auto pt-2 text-sm text-muted">{[kindText(p), size].filter(Boolean).join(" · ")}</span>
      </span>
    </Link><SaveProperty code={p.code} title={p.title} on="card" /></div>
  );
}
