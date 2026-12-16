import "server-only";
import { unstable_cache } from "next/cache";

// "Featured FLAME PH Video Updates" on the signed-in Home (owner, 16 Dec 2026): the newest videos of the FLAME PH TV
// YouTube channel, read from YouTube's public video feed (no API key), kept for 3 hours. Facebook gives no public
// feed of a Page's reels, so the Facebook reels are a link card to the Page's Reels tab.

export const YOUTUBE_CHANNEL = "https://www.youtube.com/@flamephtv";
export const FACEBOOK_REELS = "https://www.facebook.com/federationofmsmes/reels";
/** The channel id of @flamephtv (checked 16 Dec 2026). If YouTube ever answers no, the id is read again from the channel page. */
const CHANNEL_ID = "UCUzLUN-8rS1TGd5pIhuyk3w";

export type ChannelVideo = { id: string; title: string; published: string };

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** The entries of a YouTube channel feed (Atom). Only well-formed video ids pass. */
export function parseChannelFeed(xml: string, limit = 8): ChannelVideo[] {
  const out: ChannelVideo[] = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1];
    const id = e.match(/<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/)?.[1];
    const title = e.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    const published = e.match(/<published>([^<]+)<\/published>/)?.[1] ?? "";
    if (id && title) out.push({ id, title: decode(title).trim().slice(0, 140), published });
    if (out.length >= limit) break;
  }
  return out;
}

const get = async (url: string) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(3000), headers: { "user-agent": "Mozilla/5.0 (compatible; FLAMEPH-Home/1.0)" }, cache: "no-store" });
  return r.ok ? r.text() : null;
};

async function load(): Promise<ChannelVideo[]> {
  const feed = (id: string) => get(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`).catch(() => null);
  let xml = await feed(CHANNEL_ID);
  if (!xml) {
    const page = await get(YOUTUBE_CHANNEL).catch(() => null);
    const id = page?.match(/"(?:channelId|externalId)":"(UC[A-Za-z0-9_-]{22})"/)?.[1];
    if (id && id !== CHANNEL_ID) xml = await feed(id);
  }
  return xml ? parseChannelFeed(xml) : [];
}

/** Newest channel videos, or [] when YouTube can't be reached (the section then shows the channel and reels links only). */
/**
 * Kept for 3 hours, and an empty answer too (16 Dec 2026): when YouTube is slow or refuses, the Home page must not wait
 * for it again on every visit. After the 3 hours the old list keeps showing while a fresh one is fetched in the background,
 * so only the very first visit ever waits (at most a few seconds, and only for this row; the rest of Home shows at once).
 */
const cached = unstable_cache(async () => {
  try { return await load(); } catch { return []; }
}, ["flameph-youtube-videos-v2"], { revalidate: 3 * 3600 });

export async function channelVideos(): Promise<ChannelVideo[]> {
  try { return await cached(); } catch { return []; }
}
