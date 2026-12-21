import { ImageResponse } from "next/og";
import { POST_KINDS } from "@/lib/feed-rules";
import { INVESTOR_SHORT_EN } from "@/lib/legal-text";
import { SITE_HOST, sharedKind } from "@/lib/share-message";
import { loadSharedPeek } from "@/lib/share-link-server";

export const runtime = "nodejs";

/**
 * The picture in a shared post's link preview (Messenger, Viber, WhatsApp, Facebook…), 1200×630.
 *   GET /api/share-card?id=<post>&k=<kind>&s=<code>
 * With the author's own share code (share-link-server.ts): the author's name, the kind, the post's first words and its first
 * photo. Without it: a FLAME PH card that says only the kind of post. Public on purpose (chat apps fetch it signed out).
 */
const BLUE = "#003289";
const FLAME = "#e8501a";
const WARN = "#8a4b00";
// The card font has no emoji or rare symbols: leave them out rather than show empty boxes.
const plain = (s: string) => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();

/** The post's photo as a data address, fetched first so a slow or missing photo never breaks the card. JPEG or PNG only. */
async function photoData(src: string | null | undefined): Promise<string | null> {
  if (!src) return null;
  try {
    const res = await fetch(src, { signal: AbortSignal.timeout(4000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(jpeg|png)/.test(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 4_000_000 ? null : `data:${type.split(";")[0]};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const kind = sharedKind(url.searchParams.get("k"));
  const peek = await loadSharedPeek(url.searchParams.get("id") ?? "", url.searchParams.get("s"));
  const shownKind = peek?.kind ?? kind;
  const type = POST_KINDS[shownKind];
  const investor = shownKind === "investor";
  const logo = await photoData(new URL("/brand/flameph-icon.png", url.origin).toString());
  const quote = peek ? plain(peek.excerpt) : "";
  const photo = await photoData(peek?.picture);

  const pill = (
    <div style={{ display: "flex", alignSelf: "flex-start", padding: "8px 22px", borderRadius: 999, fontSize: 28, fontWeight: 700,
      background: investor ? "#fff4e0" : "#e8eefb", color: investor ? WARN : BLUE }}>{type.label}</div>
  );

  const image = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#ffffff", fontFamily: "sans-serif" }}>
        <div style={{ width: 18, height: "100%", background: FLAME, display: "flex" }} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "48px 56px", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logo && <img src={logo} width={64} height={64} alt="" style={{ borderRadius: 14 }} />}
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 34, fontWeight: 700, color: BLUE }}>FLAME PH</div>
              <div style={{ fontSize: 22, color: "#555" }}>{SITE_HOST}</div>
            </div>
          </div>

          {peek ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {pill}
              <div style={{ fontSize: 30, fontWeight: 700, color: "#111" }}>{plain(peek.author)}</div>
              {quote && <div style={{ fontSize: photo ? 34 : 40, lineHeight: 1.3, color: "#222", display: "flex", maxHeight: 310, overflow: "hidden" }}>“{quote}”</div>}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div style={{ fontSize: 50, fontWeight: 700, color: "#111", lineHeight: 1.15 }}>A FLAME PH member shared a post with you</div>
              {pill}
              <div style={{ fontSize: 30, color: "#444" }}>{investor ? INVESTOR_SHORT_EN : type.help}</div>
            </div>
          )}

          <div style={{ fontSize: 24, color: "#555", display: "flex" }}>
            {peek ? "Tap to see the post · free community for Filipino MSMEs" : "Members log in to read it · free community for Filipino MSMEs"}
          </div>
        </div>
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} width={440} height={630} alt="" style={{ objectFit: "cover" }} />
        )}
      </div>
    ),
    { width: 1200, height: 630 },
  );
  // Short edge cache: a post that is deleted or made private stops showing here within minutes.
  image.headers.set("cache-control", "public, max-age=300, s-maxage=600, stale-while-revalidate=600");
  return image;
}
