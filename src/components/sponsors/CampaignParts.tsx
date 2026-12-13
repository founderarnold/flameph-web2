import { CampaignCard } from "@/components/sponsors/CampaignCard";
import { mediaUrl } from "@/lib/content";
import { placementAreaLabel } from "@/lib/campaign-areas";
import { CAMPAIGN_STATUS, PAUSE_REASONS, campaignError, campaignStatusLabel, kindLabel, packageLabel, placementLabel, type CampaignCardData } from "@/lib/campaigns";

// Pieces shared by the owner's campaign page and Admin > Sponsors > Campaigns (Workshop Pilot Phase 6). Server only
// (pictures are turned into addresses here).

export type CampaignDetail = {
  campaign: { id: string; kind: string; status: string; business_id: string; application_id: string | null; event_id: string | null; headline: string;
    body: string | null; cta: string; destination_url: string; image_path: string | null; image_kind: string | null; image_alt: string | null;
    source_kind: string; source_ref: string | null; package: string | null; requested_package: string | null; rotation_weight: number;
    rotation_policy: string; starts_at: string | null; ends_at: string | null; pause_reason: string | null; review_note: string | null;
    approved_at: string | null; submitted_at: string | null; created_at: string; updated_at: string };
  card: CampaignCardData & { event_title: string | null; business_slug: string };
  placements: { placement: string; region_code: string | null; province_code: string | null; city_code: string | null; category: string | null; event_id: string | null }[];
  problems: string[];
  history: { from: string | null; to: string; note: string | null; at: string; by_owner: boolean }[];
  can: Record<"edit" | "submit" | "pause" | "resume" | "review", boolean>;
};

const dt = (iso: string) => new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium" }) : null);

export function CampaignStatus({ x }: { x: CampaignDetail }) {
  const c = x.campaign;
  const tone = CAMPAIGN_STATUS[c.status]?.tone;
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap items-center gap-2">
        <span className={`chip ${tone === "ok" ? "bg-ok-soft" : tone === "warn" ? "bg-warn-soft" : ""}`}>{campaignStatusLabel(c.status)}</span>
        <span className="chip">{kindLabel(c.kind)}</span>
      </p>
      <p className="text-[15px]">{c.status === "paused" && c.pause_reason ? PAUSE_REASONS[c.pause_reason] : CAMPAIGN_STATUS[c.status]?.text}</p>
      {c.review_note && (c.status === "rejected" || c.status === "paused" || c.status === "approved") && <p className="rounded-xl bg-bg-soft p-3 text-sm"><strong>Note from the FLAME PH team:</strong> {c.review_note}</p>}
    </div>
  );
}

/** The checks (0050 ad_campaign_problems). Empty = every check passes. */
export function CampaignChecks({ problems, status }: { problems: string[]; status: string }) {
  const list = problems.filter((p) => !(p === "package_missing" && status !== "approved" && status !== "paused"));
  if (status === "ended") return null;
  return list.length === 0
    ? <p className="rounded-xl bg-ok-soft p-3 text-sm font-semibold">All checks pass: public listing, public picture, allowed link, places{status === "approved" ? ", package" : ""} and dates.</p>
    : (
      <div className="rounded-xl bg-warn-soft p-3 text-sm" role="status">
        <p className="font-semibold">Fix {list.length === 1 ? "this" : "these"} first. The card cannot show until then:</p>
        <ul className="mt-1 list-disc pl-5">{list.map((p) => <li key={p}>{campaignError(p)}</li>)}</ul>
      </div>
    );
}

export function CampaignPreview({ x }: { x: CampaignDetail }) {
  return <div className="max-w-sm"><CampaignCard card={x.card} imageSrc={mediaUrl(x.card.image_path)} preview /></div>;
}

export function CampaignWhereWhen({ x }: { x: CampaignDetail }) {
  const c = x.campaign;
  return (
    <dl className="grid gap-2 text-[15px] sm:grid-cols-[10rem_minmax(0,1fr)]">
      <dt className="font-semibold">Places</dt>
      <dd><ul className="space-y-1">{x.placements.map((p, i) => (
        <li key={i}>{placementLabel(p.placement)}{p.event_id && x.card.event_title ? ` · ${x.card.event_title}` : ""}{!p.event_id ? ` · ${placementAreaLabel(p)}` : ""}{p.category ? ` · ${p.category} only` : ""}</li>
      ))}</ul></dd>
      <dt className="font-semibold">Dates</dt>
      <dd>{day(c.starts_at) ?? "From approval"} to {day(c.ends_at) ?? "no end date"}</dd>
      <dt className="font-semibold">Button opens</dt>
      <dd className="[overflow-wrap:anywhere]"><a href={c.destination_url} target="_blank" rel="noopener" className="text-primary underline">{c.destination_url.replace(/^https:\/\//, "")}</a></dd>
      <dt className="font-semibold">Package</dt>
      <dd>{c.package ? packageLabel(c.package) : `${packageLabel(c.requested_package)} (asked for)`}</dd>
      {c.status === "approved" && <><dt className="font-semibold">Rotation</dt><dd>{c.rotation_policy === "pinned" ? "Always first in its slot" : c.rotation_policy === "equal" ? "Equal turns" : `Share ${c.rotation_weight}`}</dd></>}
    </dl>
  );
}

export function CampaignHistory({ items }: { items: CampaignDetail["history"] }) {
  return (
    <ol className="space-y-2 text-sm">
      {items.map((h, i) => (
        <li key={i}><strong>{campaignStatusLabel(h.to)}</strong> · {dt(h.at)}{h.note ? ` · ${h.note}` : ""}<span className="text-muted"> · {h.by_owner ? "owner" : "FLAME PH"}</span></li>
      ))}
    </ol>
  );
}
