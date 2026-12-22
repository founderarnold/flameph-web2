import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { switchOn } from "@/lib/ecosystem-sso";
import { mediaUrl } from "@/lib/content";
import { SUPABASE_URL } from "@/lib/env";
import { SHARED_STORY_DAYS, SHARED_STORY_MAX, allowedOrigin, createStoryHref, isShareSite } from "@/lib/shared-stories";
import { groupStories, storyHref, type StoryRow } from "@/lib/stories";

export const dynamic = "force-dynamic";

/**
 * Shared stories (0060): the newest photo and video posts that their authors chose to also show on one FLAME PH site.
 *   GET /api/ecosystem/stories?site=negosyodepot|marketplaceph|managerspizza
 * Public on purpose: the member ticked "Also show on <site>", and the composer says visitors of that site will see it.
 * Only what a story needs is sent: the post's first picture (or video, or YouTube thumbnail), a one-line caption without
 * links, the author's display name and photo, and the flameph.org link. Never an email, member id or the full post.
 * Only published posts of active members, at most SHARED_STORY_DAYS old, SHARED_STORY_MAX members in all.
 * Since 22 Dec 2026 (full-screen stories, like Facebook's) each member has `items`: up to 10 stories (every photo of a
 * post, or its video), oldest first, each with its background sound (0068) and `storyUrl`, the full-screen page on
 * flameph.org where a visitor can react or reply. The first story's fields stay on the member too, for older pages.
 * The "stories" switch in settings.ecosystem turns it off (empty list). Cached for 2 minutes at the edge.
 */
const COLS = "id, author_id, author_name, body, media, video_url, created_at";

const headers = (origin: string | null) => ({
  "cache-control": "public, max-age=60, s-maxage=120, stale-while-revalidate=600",
  vary: "Origin",
  ...(origin ? { "access-control-allow-origin": origin, "access-control-allow-methods": "GET", "access-control-max-age": "86400" } : {}),
});

export async function OPTIONS(req: Request) {
  const site = new URL(req.url).searchParams.get("site");
  const origin = isShareSite(site) ? allowedOrigin(site, req.headers.get("origin")) : null;
  return new Response(null, { status: 204, headers: headers(origin) });
}

export async function GET(req: Request) {
  const site = new URL(req.url).searchParams.get("site");
  if (!isShareSite(site)) return NextResponse.json({ error: "unknown_site" }, { status: 400 });
  const origin = allowedOrigin(site, req.headers.get("origin"));
  const empty = { site, stories: [], createUrl: createStoryHref(site) };
  const admin = createAdminClient();
  if (!admin || !(await switchOn(admin, "stories"))) return NextResponse.json(empty, { headers: headers(origin) });

  const since = new Date(Date.now() - SHARED_STORY_DAYS * 86400000).toISOString();
  const read = (cols: string) => admin.from("feed_posts").select(cols)
    .eq("status", "published").contains("share_sites", [site]).gte("created_at", since)
    .order("created_at", { ascending: false }).limit(120);
  let { data, error } = await read(`${COLS}, story_sound`);
  // Before 0068 the sound column is missing: stories without sounds.
  if (error && /story_sound/.test(error.message)) ({ data, error } = await read(COLS));
  // Before 0060 the column is missing: answer an empty list, never an error the other site has to handle.
  if (error || !data) return NextResponse.json(empty, { headers: headers(origin) });

  const rows = data as unknown as StoryRow[];
  const { data: people } = rows.length
    ? await admin.from("profiles").select("id, status, avatar_path").in("id", [...new Set(rows.map((r) => r.author_id))])
    : { data: [] };
  const who = new Map(((people ?? []) as { id: string; status: string; avatar_path: string | null }[]).map((p) => [p.id, p]));
  const inactive = new Set(rows.map((r) => r.author_id).filter((id) => who.get(id)?.status !== "active"));
  const groups = groupStories(rows, SUPABASE_URL, { hide: inactive, absolute: true, maxMembers: SHARED_STORY_MAX });
  // Only what a story needs: never a member id, email or the full post.
  const stories = groups.map((g) => {
    const items = g.items.map((i) => ({
      id: i.id, picture: i.picture, video: i.video, caption: i.caption, postedAt: i.postedAt, sound: i.sound,
      url: i.url, storyUrl: storyHref(i.postId, true),
    }));
    const first = items[0];
    return {
      id: first.id.split(":")[0], name: g.name, avatar: mediaUrl(who.get(g.key)?.avatar_path ?? null),
      picture: first.picture, video: first.video, caption: first.caption, postedAt: items[items.length - 1].postedAt,
      url: first.url, items,
    };
  });
  return NextResponse.json({ ...empty, stories }, { headers: headers(origin) });
}
