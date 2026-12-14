import "server-only";
import { unstable_cache } from "next/cache";
import { articleImage } from "@/lib/news-feeds";

const UA = "Mozilla/5.0 (compatible; FLAME PH news reader; +https://www.flameph.org)";

/**
 * The share picture of one news article, read from the article page and kept for 7 days (a miss is kept too, as "",
 * so a page with no picture is not asked again on every visit). Needs no database change: the headline rows stay as
 * they are, and the daily news job warms this store for the newest headlines.
 */
const cachedImage = unstable_cache(
  async (url: string): Promise<string> => {
    try {
      const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html" }, signal: AbortSignal.timeout(5000), cache: "no-store", redirect: "follow" });
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return "";
      // The picture tags sit in the page head; the first 400 KB also covers the start of the article body.
      const html = (await res.text()).slice(0, 400_000);
      return articleImage(html, res.url || url) ?? "";
    } catch {
      return "";
    }
  },
  ["news-image-v1"],
  { revalidate: 7 * 86400 },
);

/** Pictures for a list of article links, a few at a time. Missing pictures are left out of the map. */
export async function newsImages(urls: string[], parallel = 6): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < urls.length; i += parallel) {
    const part = urls.slice(i, i + parallel);
    const got = await Promise.all(part.map((u) => cachedImage(u).catch(() => "")));
    part.forEach((u, j) => { if (got[j]) out.set(u, got[j]); });
  }
  return out;
}
