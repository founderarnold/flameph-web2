// The premium FLAME PH digital ID (owner ask, 22 Dec 2026). Turns a member's business card data (0064/0065) into what
// the ID shows. Pure functions (plus the QR code), used by the page and by the picture download (/api/digital-id).
import QRCode from "qrcode";
import type { BusinessCardData } from "@/lib/business-card";
import { pointLevel } from "@/lib/ecosystem-points";
import { gemSvg, levelTitle } from "@/lib/gem";
import { MEMBER_TYPE_TAGS, isMemberType } from "@/lib/investor";
import { minisiteUrl } from "@/lib/minisites";
import { ORG } from "@/lib/site";

export type IdData = {
  name: string; initials: string; photo: string | null; headline: string | null; code: string; since: string; status: string; active: boolean;
  level: string; levelTitle: string; memberType: string; business: string; place: string | null;
  website: string | null; facebook: string | null; mobile: string | null; tags: string[];
  qr: string; qrLabel: string; qrUrl: string; logo: string; gem: string; flame: string;
};

/** Where the QR code points (owner, 22 Dec 2026): the mini website when the member has one, otherwise the business
 *  directory listing, otherwise the public page that confirms the membership. */
export function qrTarget(card: Pick<BusinessCardData, "minisites" | "business" | "member_code">): { url: string; label: string } {
  if (card.minisites[0]) return { url: minisiteUrl(card.minisites[0].slug), label: "Scan to visit my website" };
  if (card.business?.slug) return { url: `${ORG.url}/members/${encodeURIComponent(card.business.slug)}`, label: "Scan for my business" };
  return { url: `${ORG.url}/verify/${encodeURIComponent(card.member_code)}`, label: "Scan to verify" };
}

function initials(name: string) {
  const w = name.replace(/^(Dr\.|Mr\.|Ms\.|Mrs\.|Engr\.|Atty\.)\s*/i, "").split(/\s+/).filter((x) => /^\p{L}/u.test(x));
  return w.slice(0, 2).map((x) => Array.from(x)[0]!.toLocaleUpperCase("en-PH")).join("") || "FP";
}

// The ID font has letters only: no emoji or rare symbols (they would show as empty boxes in the picture).
const plain = (s: string) => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();

/** Up to 3 short words for the "Business profile" band: the member's own ID tags, else member type and business field. */
export function idTags(card: Pick<BusinessCardData, "id_tags" | "member_type" | "business" | "industries">): string[] {
  const own = card.id_tags.map(plain).filter(Boolean).slice(0, 3);
  if (own.length) return own;
  const type = isMemberType(card.member_type) ? MEMBER_TYPE_TAGS[card.member_type].tag : "FLAME PH member";
  return [type, card.business?.sector, card.business?.subsector ?? card.industries[0]].filter((x): x is string => Boolean(x)).map(plain).slice(0, 3);
}

/**
 * Everything the ID shows, from the member's own entries. `photo`, `logo` and `flame` are links or data: addresses;
 * the picture download passes data: addresses so the picture maker never waits on another website.
 */
export async function idData(card: BusinessCardData, pics: { photo: string | null; logo: string; flame: string }): Promise<IdData> {
  const level = pointLevel(card.points_earned).name;
  const target = qrTarget(card);
  const qr = await QRCode.toDataURL(target.url, { margin: 0, width: 512, errorCorrectionLevel: "M", color: { dark: "#0b2263", light: "#ffffff" } });
  const type = isMemberType(card.member_type) ? MEMBER_TYPE_TAGS[card.member_type].tag : "FLAME PH member";
  const since = card.member_since ? new Date(card.member_since).toLocaleDateString("en-PH", { month: "short", year: "numeric", timeZone: "Asia/Manila" }) : "";
  return {
    name: plain(card.name), initials: initials(card.name), photo: pics.photo, headline: card.headline ? plain(card.headline) : null,
    code: card.member_code || "FP member", since, status: card.status, active: card.status === "active",
    level, levelTitle: levelTitle(level), memberType: type,
    business: plain(card.business?.name ?? card.minisites[0]?.name ?? "Independent member"),
    place: [card.city, card.province].filter(Boolean).join(", ") || null,
    website: card.id_website, facebook: card.id_facebook, mobile: card.id_mobile, tags: idTags(card),
    qr, qrLabel: target.label, qrUrl: target.url, logo: pics.logo, gem: gemSvg(level), flame: pics.flame,
  };
}
