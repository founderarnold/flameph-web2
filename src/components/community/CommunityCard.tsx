import { mediaUrl } from "@/lib/content";
import { BRANDS, FRESHNESS, METRICS, SCOPES, ctaOf, fmtCount, kindLabel, manila, type Brand, type Freshness, type Metric, type Scope } from "@/lib/communities";
import { CopyCommunityLink } from "./CopyCommunityLink";
import { JoinLink } from "./JoinLink";
import type { Track } from "./track";

// One official FLAME PH community (owner's master prompt, section 9). Used as the preview in Admin (Phase 1), and on the
// homepage, /impact and member Home in Phase 2. The Join / Follow / Subscribe button opens the real community in a new
// tab; joining or following still happens on the platform itself.

export type CardCommunity = {
  name: string; platform: string; platform_name?: string | null; kind: string; url: string; description?: string | null;
  logo_path?: string | null; cover_path?: string | null; brand?: string | null; scope?: string | null; region?: string | null; province?: string | null;
  city?: string | null; metric: string; cta_label?: string | null; featured?: boolean; count?: number | null;
  approximate?: boolean | null; verified_at?: string | null; freshness: Freshness;
};

const PLATFORM_COLOR: Record<string, string> = {
  facebook: "#1877F2", youtube: "#FF0000", tiktok: "#000000", instagram: "#C13584", linkedin: "#0A66C2", telegram: "#229ED9",
  viber: "#7360F2", whatsapp: "#25D366", threads: "#000000", x: "#000000", discord: "#5865F2", other: "#475569",
};

function area(c: CardCommunity) {
  if (c.scope === "city") return [c.city, c.province].filter(Boolean).join(", ");
  if (c.scope === "provincial") return c.province ?? "";
  if (c.scope === "regional") return c.region ?? "";
  return c.scope ? SCOPES[c.scope as Scope] ?? "" : "";
}

/** audience "public" (homepage, /impact, member Home) drops the admin wording ("Stale: please re-check") and says plainly
 *  how old the count is; "admin" (the preview in Admin) keeps the freshness badge. */
export function CommunityCard({ c, audience = "admin", track, change }: { c: CardCommunity; audience?: "admin" | "public"; track?: Track; change?: number | null }) {
  const logo = mediaUrl(c.logo_path);
  const cover = mediaUrl(c.cover_path);
  const color = PLATFORM_COLOR[c.platform] ?? PLATFORM_COLOR.other;
  const where = area(c);
  const counted = c.count != null;
  // Phase 6: an optional wide cover strip at the top, with the logo in front of its lower edge.
  const badge = cover ? "ring-4 ring-white" : "";
  return (
    <article className="card flex h-full min-w-0 flex-col gap-3 overflow-hidden p-4" data-cover={cover ? "yes" : undefined}>
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" width={1200} height={400} className="-mx-4 -mt-4 aspect-[3/1] w-[calc(100%+2rem)] max-w-none object-cover" loading="lazy" decoding="async" />
      )}
      <div className={`flex items-start gap-3 ${cover ? "-mt-9" : ""}`}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" width={48} height={48} className={`h-12 w-12 shrink-0 rounded-xl bg-white object-cover ${badge}`} loading="lazy" />
        ) : <span aria-hidden className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl text-lg font-extrabold text-white ${badge}`} style={{ background: color }}>{c.name.slice(0, 1).toUpperCase()}</span>}
        <div className={`min-w-0 flex-1 ${cover ? "pt-9" : ""}`}>
          <p className="text-xs font-bold uppercase tracking-wide" style={{ color }}>{kindLabel(c)}</p>
          <h3 className="break-words font-bold [overflow-wrap:anywhere] leading-snug">{c.name}</h3>
          {c.featured && <span className="mt-1 inline-block rounded-full bg-gold/20 px-2 py-0.5 text-xs font-bold text-flame-strong">Featured</span>}
        </div>
      </div>
      {c.description && <p className="text-sm text-muted [overflow-wrap:anywhere]">{c.description}</p>}
      <p className="text-xs text-muted">{[c.brand ? BRANDS[c.brand as Brand] : null, where].filter(Boolean).join(" · ")}</p>
      <div>
        <p className="font-display text-2xl font-extrabold text-primary">
          {counted ? <>{c.approximate ? "about " : ""}{fmtCount(c.count)}</> : "—"} <span className="text-sm font-semibold text-muted">{METRICS[c.metric as Metric] ?? c.metric}</span>
        </p>
        {audience === "admin" ? (
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className={`rounded-full px-2 py-0.5 font-semibold ${FRESHNESS[c.freshness].tone}`}>{FRESHNESS[c.freshness].label}</span>
            {c.verified_at && <span>Checked {manila(c.verified_at)}</span>}
          </p>
        ) : (
          <p className="mt-1 text-xs text-muted">
            {!counted ? "Count coming soon" : <>Checked {manila(c.verified_at, false)}{c.freshness !== "current" && <> · older count</>}</>}
          </p>
        )}
        {audience === "public" && counted && change ? <ChangeNote change={change} /> : null}
      </div>
      <details className="text-xs">
        <summary className="min-h-11 cursor-pointer truncate py-2 text-muted" title={c.url}>{c.url.replace(/^https:\/\/(www\.)?/, "")}</summary>
        <p className="break-all font-mono">{c.url}</p>
      </details>
      <div className="mt-auto space-y-2">
        <JoinLink href={c.url} label={ctaOf(c)} aria={`${ctaOf(c)} ${c.name} on ${kindLabel(c)} (opens a new tab)`} track={track} />
        <CopyCommunityLink url={c.url} name={c.name} track={track} />
      </div>
    </article>
  );
}

/** "▲ 1,200 since last check" (green) or "▼ 300 since last check" (red); nothing when the count didn't change. */
export function ChangeNote({ change, className = "" }: { change: number; className?: string }) {
  const up = change > 0;
  return (
    <p className={`mt-1 text-xs font-semibold ${up ? "text-green-700" : "text-red-700"} ${className}`} data-change={up ? "up" : "down"}>
      <span aria-hidden>{up ? "▲" : "▼"}</span> {up ? "Up" : "Down"} {fmtCount(Math.abs(change))} since last check
    </p>
  );
}
