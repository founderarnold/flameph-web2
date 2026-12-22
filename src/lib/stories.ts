// Member stories, Facebook-style (owner, 22 Dec 2026): tapping a story opens it full screen (not the post), each member
// can have several stories, and a story can have a background sound (0069). Stories are still member posts with a
// photo or video (no separate stories table): every photo of a post, or its video, is one story.
// Plain rules only (no server imports), so the Home row, the /stories page, the stories API and the tests share them.
import { parseMedia, postMediaUrl, youtubeId } from "@/lib/post-media";
import { storyCaption } from "@/lib/shared-stories";
import { storySound } from "@/lib/story-sounds";

/** How far back member stories reach (the same 3 days as before, and as the other sites' rows). */
export const STORY_DAYS = 3;
/** At most this many stories per member (their newest), and this many members in the row. */
export const STORIES_PER_MEMBER = 10;
export const STORY_MEMBERS = 15;

export type StoryRow = {
  id: string; author_id: string; author_name: string | null; body: string | null; media: unknown; video_url: string | null;
  created_at: string; story_sound?: string | null;
};
export type StoryItem = {
  id: string; postId: string; picture: string | null; video: string | null; caption: string; postedAt: string;
  url: string; sound: { id: string; title: string; url: string } | null; mine: string | null;
};
export type StoryGroup = { key: string; name: string; avatar: string | null; profileUrl: string | null; own: boolean; items: StoryItem[] };

/** The stories one post makes: each photo (up to 4), else its video, else its YouTube picture. None without them. */
export function postStories(r: StoryRow, supabaseUrl: string, opts: { absolute?: boolean } = {}): StoryItem[] {
  const files = parseMedia(JSON.stringify(Array.isArray(r.media) ? r.media : []), r.author_id);
  const base = { postId: r.id, caption: storyCaption(r.body), postedAt: r.created_at, sound: storySound(r.story_sound, opts.absolute), mine: null };
  const url = `${opts.absolute ? "https://www.flameph.org" : ""}/posts/${r.id}`;
  const photos = files.filter((f) => f.type === "image");
  if (photos.length) return photos.map((f, n) => ({ ...base, id: `${r.id}:${n}`, url, picture: postMediaUrl(supabaseUrl, f.path), video: null }));
  const clip = files.find((f) => f.type === "video");
  if (clip) return [{ ...base, id: `${r.id}:v`, url, picture: null, video: postMediaUrl(supabaseUrl, clip.path) }];
  const yt = youtubeId(r.video_url);
  return yt ? [{ ...base, id: `${r.id}:y`, url, picture: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, video: null }] : [];
}

/**
 * Rows (newest first) into one group per member: the member's own group first (when `viewerId` is given and has
 * stories), then everyone else by their newest story. Inside a group the stories play oldest to newest, like Facebook.
 */
export function groupStories(rows: StoryRow[], supabaseUrl: string, opts: { viewerId?: string | null; hide?: Set<string>; absolute?: boolean; maxMembers?: number } = {}): StoryGroup[] {
  const groups = new Map<string, StoryGroup>();
  const max = opts.maxMembers ?? STORY_MEMBERS;
  for (const r of rows) {
    if (opts.hide?.has(r.author_id)) continue;
    let g = groups.get(r.author_id);
    if (!g) {
      const own = Boolean(opts.viewerId) && r.author_id === opts.viewerId;
      if (!own && [...groups.values()].filter((x) => !x.own).length >= max) continue;
      g = { key: r.author_id, name: r.author_name?.trim() || "FLAME PH member", avatar: null, profileUrl: null, own, items: [] };
      groups.set(r.author_id, g);
    }
    if (g.items.length >= STORIES_PER_MEMBER) continue;
    // Rows come newest first; a post's own photos stay in their order.
    g.items.push(...postStories(r, supabaseUrl, opts).slice(0, STORIES_PER_MEMBER - g.items.length));
  }
  const out = [...groups.values()].filter((g) => g.items.length);
  for (const g of out) {
    const byPost = new Map<string, StoryItem[]>();
    for (const it of g.items) byPost.set(it.postId, [...(byPost.get(it.postId) ?? []), it]);
    g.items = [...byPost.values()].reverse().flat();
  }
  return [...out.filter((g) => g.own), ...out.filter((g) => !g.own)];
}

/** Where a story opens on flameph.org: full screen, starting at that post's first story. */
export const storyHref = (postId: string, absolute = false) => `${absolute ? "https://www.flameph.org" : ""}/stories/${postId}`;

/** The chat message a story reply sends, so the member knows which story it answers. */
export function storyReplyText(text: string, caption: string, postId: string): string {
  const said = String(text ?? "").trim().slice(0, 500);
  const about = caption ? `"${caption.length > 60 ? `${caption.slice(0, 57)}…` : caption}"` : "your story";
  return `${said}\n\n↪ Replied to your story ${about}: https://www.flameph.org${storyHref(postId)}`;
}
