import { SUPABASE_URL } from "@/lib/env";
import { parseMedia, postMediaUrl, youtubeId } from "@/lib/post-media";
import { StoriesRow } from "@/components/stories/StoriesRow";
import type { StoryGroup } from "@/lib/stories";

export { STORY_DAYS } from "@/lib/stories";
export { loadStoryGroups } from "@/lib/stories-server";

type Row = { author_id: string; media: unknown; video_url: string | null };

/** The first picture (or short video) of a post, or nothing when the post has no photo or video. Kept for older callers. */
export function storyPicture(r: Row): { picture: string | null; video: string | null } | null {
  const items = parseMedia(JSON.stringify(Array.isArray(r.media) ? r.media : []), r.author_id);
  const photo = items.find((i) => i.type === "image");
  if (photo) return { picture: postMediaUrl(SUPABASE_URL, photo.path), video: null };
  const clip = items.find((i) => i.type === "video");
  if (clip) return { picture: null, video: postMediaUrl(SUPABASE_URL, clip.path) };
  const yt = youtubeId(r.video_url);
  return yt ? { picture: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, video: null } : null;
}

/**
 * Stories row under "What's on your mind?" (owner, 16 Dec 2026), like Facebook's: Create story first, the member's
 * own stories, then other members' newest photo and video posts (several each). Since 22 Dec 2026 a tap opens the
 * stories full screen (src/lib/story-viewer.js), with reactions, quick replies, a chat reply and background sounds.
 */
export function HomeStories({ me, groups }: { me: { name: string; avatar: string | null }; groups: StoryGroup[] }) {
  return (
    <section aria-labelledby="home-stories-h" data-home="stories" className="-mx-4 border-b border-line bg-card py-3 sm:mx-0 sm:rounded-2xl sm:border">
      <h2 id="home-stories-h" className="sr-only">Stories</h2>
      <StoriesRow me={me} groups={groups} />
    </section>
  );
}
