import { cardPlace, isOwnSite, type CampaignCardData } from "@/lib/campaigns";

// The one responsive card for Workshop Sponsor and Advertisement campaigns (Workshop Pilot Phase 6). The builder's
// preview, the admin review page and (Phase 7) every placement use this same component, so what the owner previews is
// what visitors see. Always shows its label ("Workshop Sponsor" or "Advertisement"); the picture keeps a fixed space
// so the page never jumps; no autoplay, no pop-ups. Only public listing fields, never contact details.
// No hooks: works in server pages and inside the client builder.

export function CampaignCard({ card, imageSrc, preview = false, headingLevel = 3 }: { card: CampaignCardData; imageSrc: string | null; preview?: boolean; headingLevel?: 2 | 3 | 4 }) {
  const H = `h${headingLevel}` as "h2" | "h3" | "h4";
  const sponsor = card.label === "Workshop Sponsor";
  const place = cardPlace(card);
  const external = !isOwnSite(card.destination_url);
  const about = card.source_title && card.source_title !== card.business_name ? card.source_title : null;
  return (
    <article className="card flex h-full min-w-0 flex-col overflow-hidden" aria-label={`${card.label}: ${card.business_name}`}>
      <div className="relative aspect-[16/9] w-full bg-bg-soft">
        {imageSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageSrc} alt={card.image_alt || card.business_name} loading="lazy" decoding="async" width={640} height={360} className="h-full w-full object-cover" />
        ) : (
          <span aria-hidden className="grid h-full w-full place-items-center bg-primary-soft font-display text-5xl font-extrabold text-primary">{card.business_name.slice(0, 1)}</span>
        )}
        <span className={`absolute left-2 top-2 rounded-full px-2.5 py-1 text-xs font-extrabold shadow ${sponsor ? "bg-flame-strong text-white" : "bg-white text-black"}`}>{card.label}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-4">
        <p className="truncate text-sm font-semibold text-muted">
          {card.business_name}{card.business_category ? ` · ${card.business_category}` : ""}{place ? ` · ${place}` : ""}
        </p>
        <H className="text-lg font-extrabold leading-snug [overflow-wrap:anywhere]">{card.headline}</H>
        {about && <p className="text-sm font-semibold">{about}</p>}
        {card.body && <p className="text-[15px] [overflow-wrap:anywhere]">{card.body}</p>}
        {card.kiosk_label && (
          <p className="text-sm font-semibold">
            Find us at {card.kiosk_label}
            {card.kiosk_map_url && <> · <a href={card.kiosk_map_url} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center text-primary underline">Map<span className="sr-only"> of {card.kiosk_label} (opens in a new tab)</span></a></>}
          </p>
        )}
        <div className="mt-auto pt-3">
          {preview ? (
            <span className="btn btn-flame btn-sm pointer-events-none" aria-disabled="true">{card.cta}{external ? " ↗" : ""}</span>
          ) : (
            <a href={card.destination_url} {...(external ? { target: "_blank", rel: "noopener sponsored" } : { rel: sponsor ? undefined : "sponsored" })}
              className="btn btn-flame btn-sm min-h-11">
              {card.cta}{external && <span aria-hidden> ↗</span>}<span className="sr-only">{` (${card.business_name}${external ? ", opens in a new tab" : ""})`}</span>
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
