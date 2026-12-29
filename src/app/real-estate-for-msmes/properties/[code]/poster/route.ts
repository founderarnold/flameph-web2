import QRCode from "qrcode";
import { mediaUrl } from "@/lib/content";
import { OFFERS, dayText, needsCheck, placeText, priceText, propertyFacts, propertyPath } from "@/lib/properties";
import { getPartner, propertyByCode } from "@/lib/properties-server";
import { referrerIn, withReferrer } from "@/lib/property-referral";
import { findReferrer } from "@/lib/property-referral-server";
import { RE_PARTNER } from "@/lib/real-estate-partner";
import { agentCode } from "@/lib/real-estate-roles";
import { SHARE_ORIGIN } from "@/lib/real-estate-share-meta";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * A one-page A4 poster for a property. The QR code opens the property with the partner's own code in the link, and the
 * licensed broker is always printed. Not made for a property that is off the website or not checked for 30 days.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const p = await propertyByCode((await params).code), db = createAdminClient(), q = new URL(req.url).searchParams;
  if (!p || p.status !== "live" || needsCheck(p.checked_on)) return new Response("This poster is not available. The property may be taken, or its details need to be checked again.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  const tag = referrerIn({ ref: q.get("ref"), by: q.get("by") });
  const [partner, by] = await Promise.all([getPartner(), tag && db ? findReferrer(db, tag).catch(() => null) : null]);
  const url = `${SHARE_ORIGIN}${withReferrer(propertyPath(p.code), by ? tag : null)}`, agent = agentCode(p.facts?.source_ref);
  const qr = await QRCode.toString(url, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
  const photo = mediaUrl(p.photos[0]);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Poster ${esc(p.code)}</title><style>
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;background:#e8edf5;font:16px/1.35 Arial,Helvetica,sans-serif;color:#111}.tools{max-width:794px;margin:0 auto;padding:16px}.tools button{font:700 16px Arial;min-height:48px;padding:0 20px;background:#00318a;color:#fff;border:0;border-radius:10px;width:100%}.tools p{margin:10px 0 0;font-size:15px}
main{background:#fff;max-width:794px;margin:0 auto;display:flex;flex-direction:column}.photo{width:100%;aspect-ratio:16/10;object-fit:cover;display:block}.band{background:#00318a;color:#fff;padding:12px 28px;display:flex;justify-content:space-between;gap:16px;font-weight:700;font-size:22px}.in{padding:20px 28px}h1{font-size:32px;line-height:1.12;margin:4px 0 6px;overflow-wrap:anywhere}.price{font-size:42px;line-height:1.1;font-weight:800;color:#00318a}.place{font-size:18px;margin:0}
.row{display:grid;grid-template-columns:1fr 210px;gap:24px;margin-top:16px;align-items:start}ul{margin:0;padding:0;list-style:none}li{padding:6px 0;border-bottom:1px solid #ccd5e4;overflow-wrap:anywhere}li b{display:block;font-size:13px;font-weight:400;color:#47536b}.qr{text-align:center;font-weight:700}.qr svg{width:100%;display:block;border:2px solid #00318a;border-radius:8px}.qr p{margin:8px 0 0}
footer{border-top:3px solid #00318a;margin-top:auto;padding:14px 28px 18px;display:flex;gap:16px;align-items:center;font-size:14px}footer img{width:64px}footer p{margin:0 0 3px}@media(max-width:560px){.row{grid-template-columns:1fr}.qr{max-width:230px;margin:0 auto}.band{font-size:18px;padding:12px 18px}.in,footer{padding-left:18px;padding-right:18px}h1{font-size:26px}.price{font-size:32px}}
@media print{.tools{display:none}body{background:#fff}main{max-width:none;height:278mm}.photo{aspect-ratio:auto;flex:1 1 0;height:0;min-height:50mm}.band,.in,footer{flex:none}h1{font-size:28px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}li{padding:4px 0}.row{grid-template-columns:1fr 210px}@page{size:A4;margin:8mm}}</style></head><body>
<div class="tools"><button onclick="print()">Print or save as PDF</button><p>${by ? `The QR code opens this property with <b>${esc(by.name.replace(/\.$/, ""))}</b>'s own link.` : "The QR code opens this property on flameph.org."} Scan it once before you print many. Ask Mapiles Realty and the owner of the place before you put it up in public, and take it down when the property is taken.</p></div>
<main>${photo ? `<img class="photo" src="${esc(photo)}" alt="">` : ""}<div class="band"><span>${esc(OFFERS[p.offer].toUpperCase())}</span><span>${esc(p.code)}</span></div>
<div class="in"><div class="price">${esc(priceText(p))}</div><h1>${esc(p.title)}</h1><p class="place">${esc(placeText(p))}</p>
<div class="row"><ul>${propertyFacts(p).slice(0, 6).map(([l, v]) => `<li><b>${esc(l)}</b>${esc(v)}</li>`).join("")}</ul><div class="qr">${qr}<p>Scan to see photos and ask a question</p></div></div>
${p.price && p.price_on ? `<p style="font-size:13px;color:#47536b">Price as of ${esc(dayText(p.price_on))}. It may change.</p>` : ""}</div>
<footer><img src="/partners/mapiles-realty-corporate-h.png" alt=""><div><p><b>${esc(RE_PARTNER)}</b></p><p>Licensed broker: ${esc(partner.broker_name)}, PRC license no. ${esc(partner.prc_no)}${partner.dhsud_no ? `, DHSUD registration no. ${esc(partner.dhsud_no)}` : ""}</p>
${by ? `<p>Shared by: ${esc(by.name.replace(/\.$/, ""))}, ${esc(by.title)}</p>` : ""}${agent ? `<p>Listing from Mapiles agent code ${esc(agent)}</p>` : ""}<p>For affiliate marketing of Mapiles Realty. www.flameph.org</p></div></footer></main></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" } });
}
