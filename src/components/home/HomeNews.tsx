import type { SupabaseClient } from "@supabase/supabase-js";
import { agencyOf, newsGroup, type NewsGroup } from "@/lib/news-feeds";
import { newsImages } from "@/lib/news-images";
import { NewsCarousel, type NewsCardData } from "./NewsCarousel";

type Row = { id: string; url: string; title: string; source: string; published_at: string };

/** How many of each kind the Home news strip shows, mixed so one busy source never fills it. */
const PER_GROUP: Record<NewsGroup, number> = { gov: 8, news: 10, global: 6 };

/** Newest first within each kind, then interleaved: a government update, a Philippine story, a world story, and so on. */
export function mixNews(rows: Row[], per = PER_GROUP): Row[] {
  const by: Record<NewsGroup, Row[]> = { gov: [], news: [], global: [] };
  const perSource = new Map<string, number>();
  for (const r of [...rows].sort((a, b) => b.published_at.localeCompare(a.published_at))) {
    const g = newsGroup(r.source);
    const n = perSource.get(r.source) ?? 0;
    if (by[g].length >= per[g] || n >= 4) continue; // at most 4 from one source
    perSource.set(r.source, n + 1);
    by[g].push(r);
  }
  const out: Row[] = [];
  for (let i = 0; out.length < rows.length && i < 12; i++) {
    for (const g of ["gov", "news", "global", "news"] as NewsGroup[]) {
      const r = by[g].shift();
      if (r) out.push(r);
    }
  }
  return out;
}

/**
 * Negosyo News and Biz Updates on the signed-in Home (owner, 14 Dec 2026): the newest business headlines with their
 * pictures, from government agencies (PNA business desk, DOST), Philippine business news and world business news.
 * Streams in after the rest of Home, so a slow picture never holds up the feed.
 */
export async function HomeNews({ supabase }: { supabase: SupabaseClient }) {
  const since = new Date(Date.now() - 10 * 86400000).toISOString();
  const { data, error } = await supabase.from("news_headlines").select("id, url, title, source, published_at")
    .gte("published_at", since).order("published_at", { ascending: false }).limit(120);
  if (error || !data?.length) return null;
  const rows = mixNews(data as Row[]);
  const pictures = await newsImages(rows.map((r) => r.url)).catch(() => new Map<string, string>());
  const cards: NewsCardData[] = rows.map((r) => ({
    id: r.id, url: r.url, title: r.title, source: r.source, at: r.published_at,
    group: newsGroup(r.source), agency: agencyOf(r.title), image: pictures.get(r.url) ?? null,
  }));
  // The big top story is the newest one with a picture, so the first screen looks alive; the rest keep their mix.
  const lead = cards.findIndex((c) => c.image);
  if (lead > 0) cards.unshift(...cards.splice(lead, 1));
  return <NewsCarousel cards={cards} />;
}

/** Shown while the headlines and pictures load. */
export function HomeNewsSkeleton() {
  return (
    <section aria-label="Negosyo News and Biz Updates, loading" className="space-y-3">
      <div className="h-6 w-56 animate-pulse rounded bg-line" />
      <div className="aspect-[16/9] w-full animate-pulse rounded-2xl bg-line sm:aspect-[21/9]" />
      <div className="flex gap-3 overflow-hidden">{[0, 1, 2].map((i) => <div key={i} className="h-40 w-56 shrink-0 animate-pulse rounded-2xl bg-line" />)}</div>
    </section>
  );
}
