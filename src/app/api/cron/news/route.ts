import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { NEWS_SOURCES, articleHeadline, parseFeed, parseListing, type Headline, type NewsSource } from "@/lib/news-feeds";
import { newsImages } from "@/lib/news-images";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

const UA = "Mozilla/5.0 (compatible; FLAME PH news reader; +https://www.flameph.org)";

async function get(url: string, accept: string) {
  const res = await fetch(url, { headers: { "user-agent": UA, accept }, signal: AbortSignal.timeout(10000), cache: "no-store" });
  return res.ok ? (await res.text()).slice(0, 2_000_000) : null;
}

/** A news list page with no feed: its newest article links, then each article's own title and date. */
async function readPage(s: NewsSource): Promise<Headline[]> {
  const html = await get(s.url, "text/html");
  if (!html || !s.link) return [];
  const links = parseListing(html, s.url, s.link, s.max ?? 10);
  const pages = await Promise.all(links.map((u) => get(u, "text/html").catch(() => null)));
  return pages.flatMap((p, i) => (p ? [articleHeadline(p, links[i], s.name)] : [])).filter((h): h is Headline => h !== null);
}

/**
 * Every 6 hours (first run 6 AM Manila): business news headlines (title, source, link) from public Philippine,
 * government and world business news into
 * news_headlines, keeps 30 days of them, and removes post photos and videos that never made it into a post.
 * Runs from Vercel Cron (vercel.json), which sends `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Database not configured" }, { status: 503 });

  const results = await Promise.all(NEWS_SOURCES.map(async (s) => {
    try {
      if (s.kind === "page") {
        const items = await readPage(s);
        return { source: s.name, ok: items.length > 0, items };
      }
      const xml = await get(s.url, "application/rss+xml, application/atom+xml, application/xml, text/xml");
      if (!xml) return { source: s.name, ok: false, items: [] };
      return { source: s.name, ok: true, items: parseFeed(xml, s.name, { max: s.max ?? 12, filter: s.filter }) };
    } catch {
      return { source: s.name, ok: false, items: [] };
    }
  }));
  const rows = results.flatMap((r) => r.items);
  let added = 0;
  if (rows.length) {
    const { data, error } = await admin.from("news_headlines").upsert(rows, { onConflict: "url", ignoreDuplicates: true }).select("id");
    if (error) return NextResponse.json({ error: "Headlines table not ready" }, { status: 503 });
    added = data?.length ?? 0;
  }
  // Warm the picture store for the newest headlines, so the Home news cards open with their pictures.
  const { data: newest } = await admin.from("news_headlines").select("url").eq("hidden", false).order("published_at", { ascending: false }).limit(40);
  const pictures = await newsImages(((newest ?? []) as { url: string }[]).map((r) => r.url)).catch(() => new Map());
  await admin.from("news_headlines").delete().lt("published_at", new Date(Date.now() - 30 * 86400000).toISOString());

  // Post files left behind (uploaded, then removed or never posted) for more than 2 days.
  let cleaned = 0;
  const { data: orphans } = await admin.rpc("orphan_post_media", { max_rows: 200 });
  const paths = ((orphans ?? []) as { name: string }[]).map((o) => o.name);
  if (paths.length) {
    const { error } = await admin.storage.from("media").remove(paths);
    if (!error) cleaned = paths.length;
  }
  return NextResponse.json({ ok: true, added, pictures: pictures.size, cleaned, sources: results.map((r) => ({ source: r.source, ok: r.ok, found: r.items.length })) });
}
