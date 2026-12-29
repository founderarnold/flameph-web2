/* eslint-disable @next/next/no-img-element -- this draws a picture, not a page */
import { ImageResponse } from "next/og";
import { mediaUrl } from "@/lib/content";
import { photoData } from "@/lib/og-photo";
import { OFFERS, needsCheck, priceText } from "@/lib/properties";
import { getPartner, propertyByCode } from "@/lib/properties-server";
import { agentCode } from "@/lib/real-estate-roles";
import { SHARE_ORIGIN } from "@/lib/real-estate-share-meta";

export const runtime = "nodejs";
// The card font has no peso sign, emoji or rare symbols.
const plain = (s: string) => s.replace(/₱/g, "PHP ").replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();

/** The tall picture for a FLAME PH story. The license is in the picture, because a story shows only the first words of a caption. */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const p = await propertyByCode((await params).code);
  if (!p || p.status !== "live" || needsCheck(p.checked_on)) return new Response("Not available", { status: 404 });
  const [partner, photo, logo] = await Promise.all([getPartner(), photoData(mediaUrl(p.photos[0])), photoData(`${SHARE_ORIGIN}/brand/flameph-logo.png`)]);
  const source = agentCode(p.facts?.source_ref), long = p.title.length;
  const img = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#ffffff", fontFamily: "sans-serif" }}>
        {photo && <img src={photo} width={1080} height={760} alt="" style={{ objectFit: "cover" }} />}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "32px 56px 36px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", fontSize: 36, fontWeight: 700, color: "#0f7a61" }}>{`${OFFERS[p.offer]} · ${p.code}`}</div>
            <div style={{ display: "flex", fontSize: 72, fontWeight: 700, color: "#003289" }}>{plain(priceText(p))}</div>
            <div style={{ display: "flex", fontSize: long > 90 ? 36 : long > 55 ? 42 : 52, fontWeight: 700, color: "#111", lineHeight: 1.15 }}>{plain(p.title)}</div>
            <div style={{ display: "flex", fontSize: 36, color: "#444" }}>{plain(`${p.city}, ${p.province}`)}</div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 24 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 25, color: "#444", flex: 1 }}>
              <div style={{ display: "flex" }}>For affiliate marketing of Mapiles Realty</div>
              <div style={{ display: "flex" }}>{plain(`Licensed broker: ${partner.broker_name}, PRC no. ${partner.prc_no}`)}</div>
              {source && <div style={{ display: "flex" }}>{`Listing from Mapiles agent code ${source}`}</div>}
            </div>
            {logo && <img src={logo} width={215} height={72} alt="" />}
          </div>
        </div>
      </div>
    ),
    { width: 1080, height: 1350 },
  );
  const sharp = (await import("sharp")).default;
  const jpg = await sharp(Buffer.from(await img.arrayBuffer())).flatten({ background: "#fff" }).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=300, s-maxage=600", "x-robots-tag": "noindex" } });
}
