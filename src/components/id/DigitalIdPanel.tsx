import Link from "next/link";
import { DigitalIdCard } from "@/components/id/DigitalIdCard";
import { IdFrame } from "@/components/id/IdFrame";
import type { BusinessCardData } from "@/lib/business-card";
import { idData } from "@/lib/digital-id";

/**
 * The premium digital ID on a page, with Download PNG / JPG for the member's own ID. The downloads come from
 * /api/digital-id, drawn by the same DigitalIdCard, so the printed ID matches what is on screen.
 */
export async function DigitalIdPanel({ card, mine }: { card: BusinessCardData; mine: boolean }) {
  const d = await idData(card, { photo: card.photo, logo: "/brand/flameph-logo-640.webp", flame: "/brand/flameph-icon-160.webp" });
  return (
    <div className="space-y-3" data-digital-id>
      <IdFrame label={`FLAME PH digital ID of ${card.name}`}><DigitalIdCard d={d} /></IdFrame>
      {mine && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <a href="/api/digital-id?format=png" download className="btn btn-primary min-h-11 text-sm font-semibold">Download PNG</a>
            <a href="/api/digital-id?format=jpg" download className="btn btn-outline min-h-11 text-sm font-semibold">Download JPG</a>
          </div>
          <p className="text-xs text-muted">
            Ready to print at ID size: 85.6 × 54 mm, the size of a credit card (600 dpi). At the print shop, ask for &quot;CR80 PVC ID&quot; or print at
            100% on photo paper and cut. The QR code opens {d.qrLabel === "Scan to verify" ? "the page that confirms your membership" : d.qrLabel === "Scan for my business" ? "your business directory listing" : "your mini website"}.
          </p>
          {(!card.own_photo || !card.headline || card.id_tags.length === 0) && (
            <p className="rounded-xl bg-flame-soft p-3 text-sm">
              <strong>Make your ID complete:</strong>{" "}
              {!card.own_photo && "add a clear photo of your face, "}
              {!card.headline && "your position or title, "}
              {card.id_tags.length === 0 && "3 short words about what you do, "}
              and choose if your mobile, website or Facebook page shows.{" "}
              <Link href="/account/profile#business-profile" className="font-semibold underline">Edit my profile and ID</Link>
            </p>
          )}
        </>
      )}
    </div>
  );
}
