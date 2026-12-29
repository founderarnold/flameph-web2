import { ImageResponse } from "next/og";
import { mediaUrl } from "@/lib/content";
import { photoData } from "@/lib/og-photo";
import { OFFERS, priceText } from "@/lib/properties";
import { getPartner, propertyByCode } from "@/lib/properties-server";
import { agentCode } from "@/lib/real-estate-roles";
import { SHARE_ORIGIN } from "@/lib/real-estate-share-meta";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";
export const alt = "A property from Mapiles Realty Corporate H on FLAME PH";

const LOGO = { width: 215, height: 72 };
// The card font has no peso sign, emoji or rare symbols.
const plain = (s: string) => s.replace(/₱/g, "PHP ").replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();

/** The chat preview picture of a property link: its first photo, price, title and city. */
export default async function PropertyPreview({ params }: { params: Promise<{ code: string }> }) {
  const p = await propertyByCode((await params).code);
  const partner = p ? await getPartner() : null;
  const photo = p ? await photoData(mediaUrl(p.photos[0])) : null;
  const source = agentCode(p?.facts?.source_ref);
  const logo = await photoData(`${SHARE_ORIGIN}/brand/flameph-logo.png`);
  const img = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#ffffff", fontFamily: "sans-serif" }}>
        {photo && <img src={photo} width={640} height={630} alt="" style={{ objectFit: "cover" }} />}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "30px 44px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {logo && <img src={logo} width={LOGO.width} height={LOGO.height} alt="" />}
            <div style={{ display: "flex", fontSize: 24, fontWeight: 700, color: "#003289" }}>Real Estate for MSMEs</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {p && <div style={{ display: "flex", fontSize: 28, fontWeight: 700, color: "#0f7a61" }}>{p.status === "live" ? OFFERS[p.offer] : "No longer available"}</div>}
            {p?.status === "live" && <div style={{ display: "flex", fontSize: 48, fontWeight: 700, color: "#003289" }}>{plain(priceText(p))}</div>}
            <div style={{ display: "flex", fontSize: (p?.title.length ?? 0) > 80 ? 28 : (p?.title.length ?? 0) > 50 ? 34 : 42, fontWeight: 700, color: "#111", lineHeight: 1.15 }}>{plain(p?.title ?? "Properties for your business")}</div>
            {p && <div style={{ display: "flex", fontSize: 28, color: "#444" }}>{plain(`${p.city}, ${p.province}`)}</div>}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 21, color: "#555" }}>
            <div style={{ display: "flex" }}>For affiliate marketing of Mapiles Realty</div>
            {source && <div style={{ display: "flex" }}>{`Listing from Mapiles agent code ${source}`}</div>}
            {partner?.prc_no && <div style={{ display: "flex" }}>{plain(`Licensed broker: ${partner.broker_name}, PRC no. ${partner.prc_no}`)}</div>}
          </div>
        </div>
      </div>
    ),
    size,
  );
  // Chat apps skip big pictures (WhatsApp above about 600 KB), so it goes out as a small JPEG.
  const sharp = (await import("sharp")).default;
  const jpg = await sharp(Buffer.from(await img.arrayBuffer())).flatten({ background: "#fff" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { "content-type": contentType, "cache-control": "public, max-age=300, s-maxage=600" } });
}
