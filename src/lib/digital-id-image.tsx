import "server-only";
import { ImageResponse } from "next/og";
import { DigitalIdCard, ID_H, ID_W } from "@/components/id/DigitalIdCard";
import type { BusinessCardData } from "@/lib/business-card";
import { idData } from "@/lib/digital-id";

// Turns the digital ID into a print-ready picture: credit-card size (85.6 × 54 mm) at 600 dots per inch, PNG or JPG.

export const ID_DPI = 600;
const SCALE = ID_DPI / 300;

type Sharp = typeof import("sharp").default;
async function loadSharp(): Promise<Sharp | null> {
  try { return (await import("sharp")).default; } catch { return null; }
}

/** A picture from this site or the member's photo, as a JPEG or PNG data: address (the picture maker reads only those). */
async function picture(url: string | null, size: { w: number; h: number } | null, sharp: Sharp | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 8_000_000) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0];
    if (sharp) {
      const img = sharp(buf, { limitInputPixels: 40_000_000 }).rotate();
      const out = size ? await img.resize(size.w, size.h, { fit: "cover", position: "attention" }).jpeg({ quality: 90 }).toBuffer() : await img.png().toBuffer();
      return `data:image/${size ? "jpeg" : "png"};base64,${out.toString("base64")}`;
    }
    return /^image\/(jpeg|png)$/.test(type) ? `data:${type};base64,${buf.toString("base64")}` : null;
  } catch {
    return null;
  }
}

let fonts: Promise<{ name: string; data: ArrayBuffer; weight: 500 | 700 | 800; style: "normal" }[]> | null = null;
function loadFonts(origin: string) {
  fonts ??= Promise.all(([500, 700, 800] as const).map(async (weight) => {
    const r = await fetch(`${origin}/fonts/plus-jakarta-sans-latin-${weight}-normal.woff`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error("font");
    return { name: "IdJakarta", data: await r.arrayBuffer(), weight, style: "normal" as const };
  })).catch(() => { fonts = null; return []; });
  return fonts;
}

export async function digitalIdPicture(card: BusinessCardData, origin: string, format: "png" | "jpg") {
  const sharp = await loadSharp();
  const [photo, logo, flame, font] = await Promise.all([
    picture(card.photo, { w: 372 * 2, h: 444 * 2 }, sharp),
    picture(`${origin}/brand/flameph-logo.png`, null, null),
    picture(`${origin}/brand/flameph-icon.png`, { w: 160, h: 160 }, sharp),
    loadFonts(origin),
  ]);
  const d = await idData(card, { photo, logo: logo ?? `${origin}/brand/flameph-logo.png`, flame: flame ?? logo ?? "" });
  const png = Buffer.from(await new ImageResponse(<DigitalIdCard d={d} scale={SCALE} />, {
    width: ID_W * SCALE, height: ID_H * SCALE, fonts: font.length ? font : undefined,
  }).arrayBuffer());
  if (!sharp) return { body: png, type: "image/png", ext: "png" };
  if (format === "jpg") {
    const jpg = await sharp(png).flatten({ background: "#ffffff" }).jpeg({ quality: 93, chromaSubsampling: "4:4:4" }).withMetadata({ density: ID_DPI }).toBuffer();
    return { body: jpg, type: "image/jpeg", ext: "jpg" };
  }
  return { body: await sharp(png).png().withMetadata({ density: ID_DPI }).toBuffer(), type: "image/png", ext: "png" };
}
