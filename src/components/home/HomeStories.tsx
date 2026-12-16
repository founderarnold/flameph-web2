import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/env";
import { mediaUrl } from "@/lib/content";
import { parseMedia, postMediaUrl, youtubeId } from "@/lib/post-media";
import { Initials } from "@/components/ui";

/** How far back member stories reach. Stories are member posts with a photo or video (no separate stories table). */
export const STORY_DAYS = 3;
const MAX_STORIES = 10;

type Row = { id: string; author_id: string; author_name: string | null; media: unknown; video_url: string | null; created_at: string };
export type Story = { postId: string; authorId: string; name: string; picture: string | null; video: string | null; avatar: string | null };

/** The picture (or short video) a post shows as a story, or nothing when the post has no photo or video. */
export function storyPicture(r: Pick<Row, "author_id" | "media" | "video_url">): { picture: string | null; video: string | null } | null {
  const items = parseMedia(JSON.stringify(Array.isArray(r.media) ? r.media : []), r.author_id);
  const photo = items.find((i) => i.type === "image");
  if (photo) return { picture: postMediaUrl(SUPABASE_URL, photo.path), video: null };
  const clip = items.find((i) => i.type === "video");
  if (clip) return { picture: null, video: postMediaUrl(SUPABASE_URL, clip.path) };
  const yt = youtubeId(r.video_url);
  return yt ? { picture: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, video: null } : null;
}

/** Newest photo and video posts from other members (one per member), for the Stories row. */
export async function loadStories(supabase: SupabaseClient, viewerId: string, hide: Set<string>): Promise<Story[]> {
  const since = new Date(Date.now() - STORY_DAYS * 86400000).toISOString();
  const { data, error } = await supabase.from("feed_posts").select("id, author_id, author_name, media, video_url, created_at")
    .eq("status", "published").gte("created_at", since).order("created_at", { ascending: false }).limit(60);
  if (error || !data) return [];
  const seen = new Set<string>();
  const out: Story[] = [];
  for (const r of data as Row[]) {
    if (r.author_id === viewerId || hide.has(r.author_id) || seen.has(r.author_id)) continue;
    const pic = storyPicture(r);
    if (!pic) continue;
    seen.add(r.author_id);
    out.push({ postId: r.id, authorId: r.author_id, name: r.author_name?.trim() || "FLAME PH member", ...pic, avatar: null });
    if (out.length >= MAX_STORIES) break;
  }
  if (out.length) {
    const { data: people } = await supabase.from("profiles").select("id, avatar_path").in("id", out.map((s) => s.authorId));
    const av = new Map(((people ?? []) as { id: string; avatar_path: string | null }[]).map((p) => [p.id, mediaUrl(p.avatar_path)]));
    for (const s of out) s.avatar = av.get(s.authorId) ?? null;
  }
  return out;
}

const card = "relative block h-48 w-28 shrink-0 snap-start overflow-hidden rounded-xl border border-line bg-bg-soft shadow-sm sm:h-56 sm:w-32";

/**
 * Stories row under "What's on your mind?" (owner, 16 Dec 2026), like Facebook's: Create story first, then the newest
 * photo and video posts of other members. Tapping a story opens that post.
 */
export function HomeStories({ me, stories }: { me: { name: string; avatar: string | null }; stories: Story[] }) {
  return (
    <section aria-labelledby="home-stories-h" data-home="stories" className="-mx-4 border-b border-line bg-card py-3 sm:mx-0 sm:rounded-2xl sm:border">
      <h2 id="home-stories-h" className="sr-only">Stories</h2>
      <ul className="flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        <li>
          <Link href="/new-post#post-photos" prefetch={false} data-story="create" className={card}>
            <span className="block h-[68%] overflow-hidden bg-gradient-to-br from-primary-soft to-flame-soft">
              {me.avatar
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={me.avatar} alt="" className="h-full w-full object-cover" />
                : <span className="grid h-full place-items-center"><Initials name={me.name || "Me"} size={56} /></span>}
            </span>
            <span aria-hidden className="absolute left-1/2 top-[68%] grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 border-card bg-primary text-2xl font-bold leading-none text-white">+</span>
            <span className="absolute inset-x-0 bottom-2 text-center text-[13px] font-bold leading-tight">Create story</span>
          </Link>
        </li>
        {stories.map((s) => (
          <li key={s.postId}>
            <Link href={`/posts/${s.postId}`} prefetch={false} data-story="member" aria-label={`Story from ${s.name}`} className={`${card} bg-black`}>
              {s.picture
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={s.picture} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                : s.video && <video src={`${s.video}#t=0.5`} muted playsInline preload="metadata" aria-hidden className="h-full w-full object-cover" />}
              <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/70" />
              <span aria-hidden className="absolute left-2 top-2 rounded-full ring-[3px] ring-primary">
                {s.avatar
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={s.avatar} alt="" className="h-9 w-9 rounded-full object-cover" />
                  : <span className="grid h-9 w-9 place-items-center rounded-full bg-primary text-sm font-bold text-white">{s.name.charAt(0).toUpperCase()}</span>}
              </span>
              <span aria-hidden className="absolute inset-x-2 bottom-2 line-clamp-2 text-[13px] font-bold leading-tight text-white">{s.name}</span>
            </Link>
          </li>
        ))}
        {stories.length === 0 && (
          <li className="flex h-48 w-44 shrink-0 items-center rounded-xl border border-dashed border-line p-3 text-sm text-muted sm:h-56">
            Photo and video posts from members show here as stories. Be the first: tap Create story.
          </li>
        )}
      </ul>
    </section>
  );
}
