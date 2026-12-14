import QRCode from "qrcode";

// Workshop Pilot Phase 8 (0052): the printable QR code for a sponsor's kiosk. It opens www.flameph.org/k/<card>, which
// counts one scan (numbers only) and sends the person to the card's own approved link. Server component.

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.flameph.org").replace(/\/+$/, "").replace("://flameph.org", "://www.flameph.org");
export const kioskQrUrl = (campaignId: string) => `${SITE}/k/${campaignId}`;

export async function KioskQr({ campaignId, business }: { campaignId: string; business: string }) {
  const url = kioskQrUrl(campaignId);
  const svg = await QRCode.toString(url, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
  return (
    <div className="card space-y-2 p-5">
      <h2 className="text-lg font-extrabold">Kiosk QR code</h2>
      <p className="text-sm text-muted">Print this at the booth. It opens the card&apos;s own link and counts one scan per phone per day (numbers only). It works only while the card is approved, inside its dates and kiosks are switched on; otherwise it opens the business&apos;s FLAME PH page and counts nothing.</p>
      <div className="mx-auto w-full max-w-[220px] bg-white p-2" role="img" aria-label={`QR code for ${business}'s kiosk: ${url}`} dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="break-all text-center text-sm font-semibold">{url}</p>
      <p className="text-center"><a download={`kiosk-qr-${campaignId.slice(0, 8)}.svg`} href={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} className="btn btn-outline btn-sm min-h-11">Download for printing</a></p>
    </div>
  );
}
