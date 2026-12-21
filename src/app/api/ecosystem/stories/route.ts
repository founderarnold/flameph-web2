import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { switchOn } from "@/lib/ecosystem-sso";
import { storyPicture } from "@/components/home/HomeStories";
import { mediaUrl } from "@/lib/content";
import { SHARED_STORY_DAYS, SHARED_STORY_MAX, allowedOrigin, createStoryHref, isShareSite, storyCaption } from "@/lib/shared-stories";

export const dynamic = "force-dynamic";

/**
 * Shared stories (0060): the newest photo and video posts that their authors chose to also show on one FLAME PH site.
 *   GET /api/ecosystem/stories?site=negosyodepot|marketplaceph|managerspizza
 * Public on purpose: the member ticked "Also show on <site>", and the composer says visitors of that site will see it.
 * Only what a story needs is sent: the post's first picture (or video, or YouTube thumbnail), a one-line caption without
 * links, the author's display name and photo, and the flameph.org link. Never an email, member id or the full post.
 * Only published posts of active members, at most SHARED_STORY_DAYS old, one per member, SHARED_STORY_MAX in all.
 * The "stories" switch in settings.ecosystem turns it off (empty list). Cached for 2 minutes at the edge.
 */
type Row = { id: string; author_id: string; author_name: string | null; body: string; media: unknown; video_url: string | null; created_at: string };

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
  const { data, error } = await admin.from("feed_posts").select("id, author_id, author_name, body, media, video_url, created_at")
    .eq("status", "published").contains("share_sites", [site]).gte("created_at", since)
    .order("created_at", { ascending: false }).limit(80);
  // Before 0060 the column is missing: answer an empty list, never an error the other site has to handle.
  if (error || !data) return NextResponse.json(empty, { headers: headers(origin) });

  const rows = data as Row[];
  const { data: people } = rows.length
    ? await admin.from("profiles").select("id, status, avatar_path").in("id", [...new Set(rows.map((r) => r.author_id))])
    : { data: [] };
  const who = new Map(((people ?? []) as { id: string; status: string; avatar_path: string | null }[]).map((p) => [p.id, p]));
  const seen = new Set<string>();
  const stories = [];
  for (const r of rows) {
    const person = who.get(r.author_id);
    if (person?.status !== "active" || seen.has(r.author_id)) continue;
    const pic = storyPicture(r);
    if (!pic) continue;
    seen.add(r.author_id);
    stories.push({
      id: r.id, name: r.author_name?.trim() || "FLAME PH member", avatar: mediaUrl(person.avatar_path),
      picture: pic.picture, video: pic.video, caption: storyCaption(r.body), postedAt: r.created_at,
      url: `https://www.flameph.org/posts/${r.id}`,
    });
    if (stories.length >= SHARED_STORY_MAX) break;
  }
  return NextResponse.json({ ...empty, stories }, { headers: headers(origin) });
}
