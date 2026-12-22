/* eslint-disable @next/next/no-img-element */
/**
 * The premium FLAME PH digital ID (owner ask, 22 Dec 2026): a real ID card, the size of a credit card (CR80,
 * 85.6 × 54 mm, landscape). One drawing for two uses: shown on the page as HTML, and turned into a PNG or JPG picture by
 * /api/digital-id with the same code (next/og), so what members see is what they download and print.
 *
 * Every field comes from the member's own entries (profile, business listing, mini website, points). Mobile, website
 * and Facebook page appear only when the member switched them on. Only inline styles and flex boxes, because the
 * picture maker supports nothing else.
 */
import type { IdData } from "@/lib/digital-id";
import { ID_ICONS } from "@/lib/gem";

export const ID_W = 1012; // 85.7 mm at 300 dots per inch
export const ID_H = 638; // 54 mm at 300 dots per inch

const NAVY = "#0b2263";
const INK = "#0b1f55";
const GOLD = "#d4a537";
const GOLD_LIGHT = "#f3d68a";
const LABEL = "#3a5aa6";
const FONT = "IdJakarta, 'Plus Jakarta Sans', 'Trebuchet MS', Arial, sans-serif";

const clip = (v: string, n: number) => (v.length > n ? `${v.slice(0, n - 1).trimEnd()}…` : v);

export function DigitalIdCard({ d, scale = 1 }: { d: IdData; scale?: number }) {
  const z = (n: number) => Math.round(n * scale * 100) / 100;
  const nameSize = d.name.length > 26 ? 34 : d.name.length > 20 ? 40 : 48;
  const label = { display: "flex", fontSize: z(14), letterSpacing: z(3.5), color: LABEL, fontWeight: 700 } as const;
  const contacts = [
    d.website && { icon: "web", text: d.website.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "") },
    d.facebook && { icon: "fb", text: d.facebook.replace(/^https?:\/\/(www\.|m\.)?/i, "").replace(/\/$/, "") },
    d.mobile && { icon: "tel", text: d.mobile },
    d.place && { icon: "pin", text: d.place },
  ].filter(Boolean) as { icon: keyof typeof ID_ICONS; text: string }[];

  return (
    <div style={{ width: z(ID_W), height: z(ID_H), display: "flex", flexDirection: "column", position: "relative", overflow: "hidden",
      borderRadius: z(34), background: "linear-gradient(135deg, #ffffff 0%, #fbf8f1 55%, #f4efe2 100%)", fontFamily: FONT, color: INK }}>
      {/* Soft flame watermark on the right. */}
      <div style={{ position: "absolute", right: z(-120), top: z(120), width: z(420), height: z(520), display: "flex", borderRadius: z(260),
        background: "radial-gradient(circle at 30% 40%, rgba(245,179,26,0.16), rgba(232,80,26,0.06) 45%, rgba(255,255,255,0) 70%)" }} />

      {/* Header band: logo on the left, the member's rewards level on the right (in place of the old "Member ID" words). */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: z(134), padding: `0 ${z(30)}px`,
        background: "linear-gradient(115deg, #071a52 0%, #0b2a78 52%, #12388f 100%)", borderBottom: `${z(4)}px solid ${GOLD}` }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff", borderRadius: z(18), padding: `${z(8)}px ${z(14)}px`,
          border: `${z(3)}px solid ${GOLD_LIGHT}`, boxShadow: `0 ${z(4)}px ${z(14)}px rgba(0,0,0,0.25)` }}>
          <img src={d.logo} width={z(258)} height={z(86)} alt="FLAME PH" style={{ objectFit: "contain" }} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: z(14) }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <div style={{ display: "flex", fontSize: z(15), letterSpacing: z(6), color: GOLD_LIGHT, fontWeight: 700, borderBottom: `${z(2)}px solid ${GOLD}`, paddingBottom: z(3) }}>USER LEVEL</div>
            <div style={{ display: "flex", fontSize: z(d.levelTitle.length > 16 ? 34 : 40), fontWeight: 800, color: "#ffffff", marginTop: z(4), lineHeight: 1.1 }}>{d.levelTitle}</div>
            <div style={{ display: "flex", fontSize: z(17), color: "#d6e0ff", marginTop: z(4), fontWeight: 500 }}>{d.memberType}</div>
          </div>
          <img src={d.gem} width={z(78)} height={z(78)} alt="" />
        </div>
      </div>

      {/* Body: photo, name, member details and business details. */}
      <div style={{ display: "flex", padding: `${z(20)}px ${z(30)}px 0 ${z(30)}px`, gap: z(24) }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: z(196) }}>
          <div style={{ display: "flex", width: z(196), height: z(232), borderRadius: z(20), padding: z(5),
            background: `linear-gradient(160deg, ${GOLD_LIGHT}, ${GOLD} 55%, #a8740a)`, boxShadow: `0 ${z(6)}px ${z(16)}px rgba(11,34,99,0.22)` }}>
            {d.photo ? (
              <img src={d.photo} width={z(186)} height={z(222)} alt="" style={{ borderRadius: z(16), objectFit: "cover", width: z(186), height: z(222) }} />
            ) : (
              <div style={{ display: "flex", width: z(186), height: z(222), borderRadius: z(16), background: "linear-gradient(160deg,#e8eefb,#c9d6f3)",
                alignItems: "center", justifyContent: "center", fontSize: z(72), fontWeight: 800, color: NAVY }}>{d.initials}</div>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: z(6), marginTop: z(-18), padding: `${z(5)}px ${z(14)}px`, borderRadius: z(10),
            background: NAVY, border: `${z(2)}px solid ${GOLD}`, color: "#ffffff", fontSize: z(14), fontWeight: 800, letterSpacing: z(2) }}>
            <img src={d.gem} width={z(18)} height={z(18)} alt="" />
            <div style={{ display: "flex" }}>{d.level.toUpperCase()}</div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
          <div style={label}>NAME</div>
          <div style={{ display: "flex", fontSize: z(nameSize), fontWeight: 800, color: INK, lineHeight: 1.1, marginTop: z(2) }}>{clip(d.name, 34)}</div>
          {d.headline && (
            <div style={{ display: "flex", alignSelf: "flex-start", alignItems: "center", gap: z(8), marginTop: z(8), padding: `${z(6)}px ${z(16)}px`, borderRadius: z(12),
              background: "linear-gradient(90deg, #071a52, #12388f)", border: `${z(2)}px solid ${GOLD}`, color: "#ffffff", fontSize: z(19), fontWeight: 700 }}>
              <img src={d.flame} width={z(22)} height={z(22)} alt="" />
              <div style={{ display: "flex" }}>{clip(d.headline, 40)}</div>
            </div>
          )}
          <div style={{ display: "flex", marginTop: z(12), gap: z(18) }}>
            <div style={{ display: "flex", flexDirection: "column", width: z(250) }}>
              <div style={label}>MEMBER ID</div>
              <div style={{ display: "flex", fontSize: z(30), fontWeight: 800, color: INK, letterSpacing: z(1) }}>{d.code}</div>
              <div style={{ display: "flex", marginTop: z(8), gap: z(18) }}>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <div style={label}>SINCE</div>
                  <div style={{ display: "flex", fontSize: z(21), fontWeight: 700 }}>{d.since}</div>
                </div>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <div style={label}>STATUS</div>
                  <div style={{ display: "flex", marginTop: z(2), padding: `${z(2)}px ${z(12)}px`, borderRadius: z(8), fontSize: z(17), fontWeight: 800,
                    color: "#ffffff", background: d.active ? "#16834a" : "#8a4b00", alignItems: "center", gap: z(6) }}>
                    {d.active && <img src={ID_ICONS.check} width={z(18)} height={z(18)} alt="" />}
                    <div style={{ display: "flex" }}>{d.active ? "Active" : d.status.charAt(0).toUpperCase() + d.status.slice(1)}</div>
                  </div>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, borderLeft: `${z(2)}px solid #e3dccb`, paddingLeft: z(16) }}>
              <div style={label}>BUSINESS</div>
              <div style={{ display: "flex", fontSize: z(d.business.length > 22 ? 20 : 25), fontWeight: 800, color: INK, lineHeight: 1.15 }}>{clip(d.business, 56)}</div>
              {contacts.slice(0, d.business.length > 26 ? 2 : 3).map((c) => (
                <div key={c.icon} style={{ display: "flex", alignItems: "center", gap: z(7), marginTop: z(5), fontSize: z(15), color: c.icon === "pin" ? INK : "#12388f", fontWeight: 600 }}>
                  <img src={ID_ICONS[c.icon]} width={z(20)} height={z(20)} alt="" />
                  <div style={{ display: "flex" }}>{clip(c.text, 30)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Business profile band and the QR code. */}
      <div style={{ display: "flex", alignItems: "flex-end", padding: `${z(12)}px ${z(30)}px 0 ${z(30)}px`, gap: z(18) }}>
        <div style={{ display: "flex", flex: 1, alignItems: "center", gap: z(14), height: z(92), padding: `0 ${z(18)}px`, borderRadius: z(16),
          background: "linear-gradient(90deg, #eef3fc, #f8f6ef)", border: `${z(2)}px solid #c9d6f3` }}>
          <img src={d.flame} width={z(44)} height={z(44)} alt="" />
          <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            <div style={label}>BUSINESS PROFILE</div>
            <div style={{ display: "flex", alignItems: "center", marginTop: z(4), fontSize: z(d.tags.join("").length > 50 ? 16 : 19), fontWeight: 700, color: INK }}>
              {d.tags.map((t, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center" }}>
                  {i > 0 && <div style={{ display: "flex", width: z(2), height: z(22), background: GOLD, margin: `0 ${z(12)}px` }} />}
                  <div style={{ display: "flex" }}>{clip(t, 30)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: z(-60) }}>
          <div style={{ display: "flex", padding: z(7), borderRadius: z(14), background: "#ffffff", border: `${z(3)}px solid ${GOLD}` }}>
            <img src={d.qr} width={z(128)} height={z(128)} alt={`QR code: ${d.qrLabel}`} />
          </div>
          <div style={{ display: "flex", marginTop: z(4), fontSize: z(11), letterSpacing: z(2), color: LABEL, fontWeight: 700 }}>{d.qrLabel.toUpperCase()}</div>
        </div>
      </div>

      {/* Footer: motto, the organisation's full name and the website. */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: `${z(8)}px ${z(30)}px 0 ${z(30)}px`, flex: 1 }}>
        <div style={{ display: "flex", alignItems: "center", gap: z(14) }}>
          <div style={{ display: "flex", fontSize: z(24), fontWeight: 800 }}>
            <span style={{ color: "#0b2a78", marginRight: z(7) }}>Build.</span><span style={{ color: "#d4000f", marginRight: z(7) }}>Fuel.</span><span style={{ color: "#f0a10a" }}>Empower.</span>
          </div>
          <div style={{ display: "flex", width: z(2), height: z(30), background: "#d8cfb8" }} />
          <div style={{ display: "flex", flexDirection: "column", fontSize: z(10), letterSpacing: z(2.2), color: NAVY, fontWeight: 600 }}>
            <div style={{ display: "flex" }}>FOUNDERS AND LEADERS ADVANCING</div>
            <div style={{ display: "flex" }}>MSME ECOSYSTEM PHILIPPINES</div>
          </div>
        </div>
        <div style={{ display: "flex", fontSize: z(14), letterSpacing: z(4), color: NAVY, fontWeight: 800 }}>FLAMEPH.ORG</div>
      </div>
      <div style={{ display: "flex", height: z(12), background: "linear-gradient(90deg, #c8102e 0%, #e8501a 35%, #f5b31a 65%, #d4000f 100%)" }} />
    </div>
  );
}
