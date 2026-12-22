import { ImageResponse } from "next/og";
import { compareRows } from "@/lib/calculator-results";
import { loadSharedResult } from "@/lib/calculator-results-server";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A FLAME PH business calculator result";

const BLUE = "#003289";
const FLAME = "#e8501a";
// The card font has no emoji or rare symbols; "₱" is written as "PHP " so it never shows as an empty box.
const plain = (s: string) => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/₱/g, "PHP ").replace(/\s+/g, " ").trim();

/** The chat preview picture of a shared calculator result: the FLAME PH look, the result's name and its top numbers. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const r = await loadSharedResult((await params).id);
  const rows = r ? compareRows([r]).slice(0, 4) : [];
  const img = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#ffffff", fontFamily: "sans-serif" }}>
        <div style={{ width: 18, height: "100%", background: FLAME, display: "flex" }} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "48px 56px", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 30, fontWeight: 700, color: BLUE }}>FLAME PH · {plain(r?.calculatorTitle ?? "Business calculators")}</div>
            <div style={{ fontSize: 54, fontWeight: 700, color: "#111", marginTop: 10, lineHeight: 1.1 }}>{plain(r?.title ?? "Free business calculators for MSMEs")}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {rows.map((row) => (
              <div key={row.key} style={{ display: "flex", justifyContent: "space-between", fontSize: 34, borderBottom: "2px solid #e5e7eb", paddingBottom: 8 }}>
                <span style={{ color: "#444" }}>{plain(row.label)}</span>
                <span style={{ fontWeight: 700, color: BLUE }}>{plain(row.values[0])}</span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 24, color: "#555", display: "flex" }}>Free business calculators for Filipino MSMEs · www.flameph.org</div>
        </div>
      </div>
    ),
    size,
  );
  img.headers.set("cache-control", "public, max-age=300, s-maxage=600");
  return img;
}
