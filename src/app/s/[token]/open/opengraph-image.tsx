import { ImageResponse } from "next/og";
import { mediaUrl } from "@/lib/content";
import { ORG } from "@/lib/site";
import { pagePhoto, photoData } from "@/lib/og-photo";
import { SITE_NAMES } from "@/lib/share-earn";
import { sharedOffer } from "@/lib/share-earn-server";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "An offer shared by a FLAME PH member";

const BLUE = "#003289";
const FLAME = "#e8501a";
// The card font has no emoji or rare symbols: leave them out rather than show empty boxes.
const plain = (s: string) => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();

/**
 * The chat preview picture of a Share and earn link: the product's own photo (from the offer's page on one of our
 * sites), or else the business's photo or logo; the offer, the business and the website. Never who shared it.
 */
export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const o = await sharedOffer((await params).token);
  const photo = o ? (await photoData(await pagePhoto(o.dest_url))) ?? (await photoData(mediaUrl(o.photo))) : null;
  const logo = await photoData(`${ORG.url}/brand/flameph-icon.png`);
  const img = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#ffffff", fontFamily: "sans-serif" }}>
        <div style={{ width: 18, height: "100%", background: FLAME, display: "flex" }} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "48px 52px", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            {logo && <img src={logo} width={60} height={60} alt="" style={{ borderRadius: 14 }} />}
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: BLUE }}>{o ? `FLAME PH · ${SITE_NAMES[o.site]}` : "FLAME PH"}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {o?.ended && <div style={{ display: "flex", alignSelf: "flex-start", background: "#fff4e0", color: "#8a4b00", borderRadius: 999, padding: "6px 20px", fontSize: 26, fontWeight: 700 }}>Tapos na ang alok na ito</div>}
            <div style={{ display: "flex", fontSize: (o?.title.length ?? 0) > 45 ? 46 : 58, fontWeight: 700, color: "#111", lineHeight: 1.12 }}>{plain(o?.title ?? "Offers from FLAME PH members")}</div>
            {o && <div style={{ display: "flex", fontSize: 32, fontWeight: 700, color: BLUE }}>{plain(o.business)}</div>}
            {o && <div style={{ display: "flex", fontSize: 27, color: "#444", lineHeight: 1.35, maxHeight: 150, overflow: "hidden" }}>{plain(o.blurb)}</div>}
          </div>
          <div style={{ display: "flex", fontSize: 24, color: "#555" }}>Shared by a FLAME PH member</div>
        </div>
        {photo && (
          <img src={photo} width={500} height={630} alt="" style={{ objectFit: "cover" }} />
        )}
      </div>
    ),
    size,
  );
  img.headers.set("cache-control", "public, max-age=300, s-maxage=600");
  return img;
}
