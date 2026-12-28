import Image from "next/image";
import { RE_PARTNER, RE_PARTNER_FOR, RE_PARTNER_LINE } from "@/lib/real-estate-partner";

/** Who handles real estate on flameph.org, shown right above every real estate form. */
export function RealEstatePartnerNote({ who }: { who: keyof typeof RE_PARTNER_FOR }) {
  return (
    <aside className="mb-5 flex items-center gap-4 rounded-2xl border border-line bg-bg-soft p-4" data-real-estate-partner>
      <Image src="/partners/mapiles-realty-corporate-h.png" alt={RE_PARTNER} width={112} height={112} className="h-14 w-14 shrink-0 rounded-lg bg-white object-contain" />
      <p className="min-w-0 text-[15px]"><b>{RE_PARTNER_LINE}</b> {RE_PARTNER_FOR[who]}</p>
    </aside>
  );
}
