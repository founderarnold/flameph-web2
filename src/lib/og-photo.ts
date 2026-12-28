import "server-only";

/**
 * A photo for a link preview picture, as a data address. Fetched first, so a slow or missing photo never breaks the
 * picture. JPEG and PNG are used as they are; WebP and AVIF are changed to JPEG because the picture maker can't read them.
 */
export async function photoData(src: string | null | undefined): Promise<string | null> {
  if (!src) return null;
  try {
    const res = await fetch(src, { signal: AbortSignal.timeout(4000) });
    const type = (res.headers.get("content-type") ?? "").split(";")[0];
    if (!res.ok || !/^image\/(jpeg|png|webp|avif)$/.test(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 4_000_000) return null;
    if (/jpeg|png/.test(type)) return `data:${type};base64,${buf.toString("base64")}`;
    const sharp = (await import("sharp")).default;
    const jpg = await sharp(buf).resize(900, 900, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).jpeg({ quality: 82 }).toBuffer();
    return `data:image/jpeg;base64,${jpg.toString("base64")}`;
  } catch {
    return null;
  }
}

const OWN_SITES = /^https:\/\/(www\.)?(flameph\.org|marketplaceph\.com|negosyodepot\.com|managerspizza\.com)\//;
const PHOTO_HOSTS = /^https:\/\/([a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/|(www\.)?(flameph\.org|marketplaceph\.com|negosyodepot\.com|managerspizza\.com)\/)/;
/** Brand pictures are the same on every page, so they say nothing about the offer. */
const BRAND = /\/brand\/|logo|social-preview/i;

/** The preview photo a page on one of our own four sites gives for itself (a MarketplacePH listing's product photo). */
export async function pagePhoto(page: string): Promise<string | null> {
  if (!OWN_SITES.test(page)) return null;
  try {
    const res = await fetch(page, { signal: AbortSignal.timeout(4000), headers: { "user-agent": "FLAMEPH-link-preview" } });
    if (!res.ok || !OWN_SITES.test(res.url)) return null;
    const html = (await res.text()).slice(0, 200_000);
    const tag = html.match(/<meta[^>]+property="og:image"[^>]*>/i)?.[0].match(/content="([^"]+)"/i)?.[1]?.replaceAll("&amp;", "&");
    return tag && PHOTO_HOSTS.test(tag) && !BRAND.test(tag) ? tag : null;
  } catch {
    return null;
  }
}
