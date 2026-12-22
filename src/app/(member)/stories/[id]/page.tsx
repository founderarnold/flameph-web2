import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { blockedIds, mutedIds } from "@/lib/people";
import { loadStoryGroups } from "@/lib/stories-server";
import { StoriesScreen } from "@/components/stories/StoriesScreen";

export const metadata = { title: "Stories", robots: { index: false } };

const uuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/**
 * A member's stories, full screen (owner, 22 Dec 2026), starting at one post's first story. The Stories row opens the
 * same viewer without coming here; this page is for links: from the other FLAME PH sites (Reply or react there opens
 * this, the reply already typed in `?say=`), from story replies in Messages, and before the Home page's script loads.
 * A post that is no longer a story (older than 3 days, or without a photo or video) opens as a normal post.
 */
export default async function StoriesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ say?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!uuid(id)) redirect("/home");
  const say = typeof sp.say === "string" ? sp.say.slice(0, 500) : "";
  const { supabase, user } = await requireUser(`/stories/${id}${say ? `?say=${encodeURIComponent(say)}` : ""}`);
  const [muted, blocked] = await Promise.all([mutedIds(supabase, user.id), blockedIds(supabase, user.id)]);
  const groups = await loadStoryGroups(supabase, user.id, new Set([...muted, ...blocked]));
  const g = groups.findIndex((x) => x.items.some((i) => i.postId === id));
  if (g < 0) redirect(`/posts/${id}`);
  const item = groups[g].items.findIndex((i) => i.postId === id);
  return <StoriesScreen groups={groups} group={g} item={item} say={groups[g].own ? "" : say} />;
}
