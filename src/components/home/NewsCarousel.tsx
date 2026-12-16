"use client";
import { useMemo, useState } from "react";
import type { NewsGroup } from "@/lib/news-feeds";

export type NewsCardData = { id: string; url: string; title: string; source: string; at: string; group: NewsGroup; agency: string | null; image: string | null };

type Tab = "all" | "gov" | "news" | "global";
const TABS: { key: Tab; label: string }[] = [
  { key: "all", label: "Top stories" },
  { key: "gov", label: "Biz updates" },
  { key: "news", label: "PH business" },
  { key: "global", label: "World" },
];
const KIND: Record<NewsGroup, string> = { gov: "Biz update", news: "Negosyo News", global: "World business" };

function ago(iso: string) {
  const h = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 3600000));
  if (h < 1) return "Just now";
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "Yesterday" : `${d} days ago`;
}

/** A picture from the publisher; if it fails to load, the card shows a FLAME PH coloured panel with the source instead. */
function Picture({ card, big }: { card: NewsCardData; big?: boolean }) {
  const [broken, setBroken] = useState(false);
  const label = card.agency ?? card.source.split(/\s+/).map((w) => w[0]).join("").slice(0, 4);
  if (!card.image || broken) {
    const tone = card.group === "gov" ? "from-primary to-[#0a4fc4]" : card.group === "global" ? "from-[#0b3d3a] to-[#11706a]" : "from-flame-strong to-[#f0a020]";
    return (
      <span aria-hidden className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${tone} text-white`}>
        <span className={`${big ? "text-5xl" : "text-3xl"} font-extrabold tracking-tight opacity-90`}>{label}</span>
      </span>
    );
  }
  return (
    // Publisher pictures come from many sites, so a plain img (no image proxy); no-referrer keeps the member's page private.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={card.image} alt="" loading={big ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer"
      onError={() => setBroken(true)} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none" />
  );
}

function Tag({ card }: { card: NewsCardData }) {
  return (
    <span className={`inline-flex w-fit self-start rounded-full px-2 py-0.5 text-xs font-bold ${card.group === "gov" ? "bg-primary text-primary-fg" : card.group === "global" ? "bg-[#11706a] text-white" : "bg-flame-strong text-white"}`}>
      {card.agency && card.group !== "global" ? `${card.agency} · ${KIND[card.group]}` : KIND[card.group]}
    </span>
  );
}

/**
 * Negosyo News and Biz Updates: a big top story, then a row of picture cards to swipe, with tabs for government
 * updates, Philippine business news and world business news. Every card opens the full story on the source's site.
 */
export function NewsCarousel({ cards }: { cards: NewsCardData[] }) {
  const [tab, setTab] = useState<Tab>("all");
  const [more, setMore] = useState(false);
  const shown = useMemo(() => cards.filter((c) => tab === "all" || c.group === tab || (tab === "gov" && c.agency && c.group === "news")), [cards, tab]);
  const counts = useMemo(() => ({
    all: cards.length, gov: cards.filter((c) => c.group === "gov" || (c.agency && c.group === "news")).length,
    news: cards.filter((c) => c.group === "news").length, global: cards.filter((c) => c.group === "global").length,
  }), [cards]);
  const [lead, ...rest] = shown;
  const row = more ? rest : rest.slice(0, 10);

  return (
    <section aria-labelledby="home-news-h" data-home="news" className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h2 id="home-news-h" className="text-lg font-bold">Negosyo News &amp; Biz Updates</h2>
          <p className="text-sm text-muted">Government updates (DTI, SEC, BSP, DOST and more), PH business desks and world business news</p>
        </div>
      </div>
      <div role="tablist" aria-label="Kind of news" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {TABS.filter((t) => t.key === "all" || counts[t.key] > 0).map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => { setTab(t.key); setMore(false); }}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors ${tab === t.key ? "border-primary bg-primary text-primary-fg" : "border-line bg-card hover:border-primary"}`}>
            {t.label} <span className="opacity-75">({counts[t.key]})</span>
          </button>
        ))}
      </div>

      {lead && (
        <a href={lead.url} target="_blank" rel="noopener noreferrer" data-news="lead"
          className="group relative block overflow-hidden rounded-2xl border border-line bg-card shadow-sm focus-visible:outline-2 focus-visible:outline-primary">
          <span className="block aspect-[16/9] w-full overflow-hidden sm:aspect-[21/9]"><Picture card={lead} big /></span>
          <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" aria-hidden />
          <span className="absolute inset-x-0 bottom-0 space-y-1.5 p-4 text-white">
            <Tag card={lead} />
            <span className="line-clamp-3 block text-lg font-extrabold leading-snug drop-shadow sm:text-xl">{lead.title}</span>
            <span className="block text-xs font-semibold opacity-90">{lead.source} · {ago(lead.at)} · Read the story <span aria-hidden>↗</span></span>
          </span>
        </a>
      )}

      {row.length > 0 && (
        <ul aria-label="More stories" className={more ? "grid grid-cols-1 gap-3 sm:grid-cols-2" : "-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0"}>
          {row.map((c) => (
            <li key={c.id} className={more ? "min-w-0" : "w-60 shrink-0 snap-start sm:w-64"}>
              <a href={c.url} target="_blank" rel="noopener noreferrer" className="group card flex h-full flex-col overflow-hidden hover:border-primary">
                <span className="block aspect-[16/9] w-full overflow-hidden bg-line"><Picture card={c} /></span>
                <span className="flex flex-1 flex-col gap-1.5 p-3">
                  <Tag card={c} />
                  <span className="line-clamp-3 text-sm font-bold leading-snug">{c.title}</span>
                  <span className="mt-auto text-xs text-muted">{c.source} · {ago(c.at)}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {rest.length > 10 && (
        <button type="button" onClick={() => setMore((m) => !m)} className="btn btn-outline min-h-11 w-full text-sm">
          {more ? "Show fewer stories" : `See all ${shown.length} stories`}
        </button>
      )}
      <p className="text-xs text-muted">Headlines and pictures belong to their publishers. Tap a story to read it on their site.</p>
    </section>
  );
}
