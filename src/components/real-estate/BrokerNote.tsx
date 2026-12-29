import Image from "next/image";
import { mapilesFor } from "@/lib/mapiles-link";
import { RE_PARTNER } from "@/lib/real-estate-partner";
import { postNotes } from "@/lib/real-estate-roles";
import type { Partner } from "@/lib/properties";

/** Who is responsible for a property. The same on every property, set once by an admin and never typed per listing. */
export function BrokerNote({ partner, agent, original }: { partner: Partner; agent: string | null; original: string | null }) {
  return (
    <section aria-label="Who handles this property" className="rounded-2xl border border-line bg-bg-soft p-4" data-broker>
      <div className="flex items-center gap-4">
        <Image src="/partners/mapiles-realty-corporate-h.png" alt="" width={112} height={112} className="h-14 w-14 shrink-0 rounded-lg bg-white object-contain" />
        <div className="min-w-0">
          <p className="text-sm text-muted">Handled by</p>
          <p className="font-extrabold">{RE_PARTNER}</p>
        </div>
      </div>
      <dl className="mt-3 space-y-1 text-[15px]">
        <div><dt className="inline text-muted">Licensed broker: </dt><dd className="inline font-bold">{partner.broker_name}</dd></div>
        <div><dt className="inline text-muted">PRC license no.: </dt><dd className="inline font-bold">{partner.prc_no}</dd></div>
        {partner.dhsud_no && <div><dt className="inline text-muted">DHSUD registration no.: </dt><dd className="inline font-bold">{partner.dhsud_no}</dd></div>}
        {agent && <div data-source-agent><dt className="inline text-muted">Listing from Mapiles agent code: </dt><dd className="inline font-bold">{agent}</dd></div>}
      </dl>
      {agent && original && <a href={mapilesFor(original, agent)} target="_blank" rel="noopener nofollow" className="inline-flex min-h-11 items-center font-semibold text-primary underline" data-original>See the original on mapiles.ai</a>}
      <div className="mt-3 border-t border-line pt-3" data-post-notes><p className="font-extrabold">Before you deal with anyone</p><ul className="mt-1 list-disc space-y-1 pl-5 text-[15px]">{postNotes(partner).map((n) => <li key={n}>{n}</li>)}</ul></div>
      <p className="mt-3 text-sm text-muted">Never pay a reservation or deposit before you visit and see the papers. FLAME PH does not collect payments for properties.</p>
    </section>
  );
}
