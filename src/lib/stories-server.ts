import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/env";
import { mediaUrl } from "@/lib/content";
import { STORY_DAYS, groupStories, type StoryGroup, type StoryRow } from "@/lib/stories";

const COLS = "id, author_id, author_name, body, media, video_url, created_at";

/**
 * Stories for a signed-in member: their own first, then other members' (not muted or blocked), several each, with the
 * member's own reaction on each, so the full-screen viewer shows it. Reads what the member may see (row level security).
 * Before the 0069 update the sound column is missing: stories still show, without sounds.
 */
export async function loadStoryGroups(supabase: SupabaseClient, viewerId: string, hide: Set<string>): Promise<StoryGroup[]> {
  const since = new Date(Date.now() - STORY_DAYS * 86400000).toISOString();
  const read = (cols: string) => supabase.from("feed_posts").select(cols)
    .eq("status", "published").gte("created_at", since).order("created_at", { ascending: false }).limit(150);
  let { data, error } = await read(`${COLS}, story_sound`);
  if (error && /story_sound/.test(error.message)) ({ data, error } = await read(COLS));
  if (error || !data) return [];
  const groups = groupStories(data as unknown as StoryRow[], SUPABASE_URL, { viewerId, hide });
  if (!groups.length) return groups;
  const posts = [...new Set(groups.flatMap((g) => g.items.map((i) => i.postId)))];
  const [{ data: people }, { data: mine }] = await Promise.all([
    supabase.from("profiles").select("id, avatar_path").in("id", groups.map((g) => g.key)),
    supabase.from("feed_reactions").select("post_id, kind").eq("user_id", viewerId).in("post_id", posts),
  ]);
  const av = new Map(((people ?? []) as { id: string; avatar_path: string | null }[]).map((p) => [p.id, mediaUrl(p.avatar_path)]));
  const reacted = new Map(((mine ?? []) as { post_id: string; kind: string }[]).map((r) => [r.post_id, r.kind]));
  for (const g of groups) {
    g.avatar = av.get(g.key) ?? null;
    for (const it of g.items) it.mine = reacted.get(it.postId) ?? null;
  }
  return groups;
}
