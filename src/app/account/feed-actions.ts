"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { feedResult, withFocus } from "@/lib/member-shell";
import { safeNext } from "@/lib/safe-next";
import { COMMENT_MAX, POST_ERRORS, POST_MAX, isAudience, isPostKind, isReaction, parseCategory, postErrorCode, type ReactionKind } from "@/lib/feed-rules";
import { isGroupSlug } from "@/lib/groups";
import { parseMedia, videoLink } from "@/lib/post-media";
import { cleanShareSites } from "@/lib/shared-stories";
import { isStorySound } from "@/lib/story-sounds";

const s = (v: FormDataEntryValue | null, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null);
const back = (fd: FormData) => safeNext(s(fd.get("back")), "/home");

export type FormState = { error?: string; values?: Record<string, string>; done?: "commented" | "comment-held"; at?: number };

/** New Post: publish, then go back to the feed scrolled to the new post. */
export async function createPost(_: FormState, fd: FormData): Promise<FormState> {
  const { supabase, user } = await requireUser("/new-post");
  const typed = typeof fd.get("body") === "string" ? (fd.get("body") as string).trim() : "";
  const kind = s(fd.get("kind"), 20);
  const cat = parseCategory(s(fd.get("category"), 200));
  const audience = s(fd.get("audience"), 20);
  const groupSlug = s(fd.get("group"), 80);
  const media = parseMedia(s(fd.get("media"), 4000), user.id);
  const rawLink = s(fd.get("video_url"), 400);
  const link = videoLink(rawLink);
  // "Also show on" other FLAME PH sites (0060). Never for Friends-only or group posts (the database checks it too).
  const share = (isAudience(audience) && audience !== "members") || isGroupSlug(groupSlug) ? [] : cleanShareSites(fd.getAll("share_sites"));
  const sound = s(fd.get("story_sound"), 40);
  // "Create story" (owner, 22 Dec 2026): like Facebook, a photo or video story needs no words. The post still needs
  // text for the feed and the forum, so an empty caption becomes a short line.
  const story = s(fd.get("story"), 2) === "1";
  const raw = story && typed.length < 2 && (media.length || link) ? "📸 New story" : typed;
  const values = { body: typed, story_sound: isStorySound(sound) ? sound : "", kind, category: s(fd.get("category"), 200), audience, group: groupSlug, media: JSON.stringify(media), video_url: rawLink, share_sites: share.join(",") };
  if (rawLink && !link) return { error: POST_ERRORS.bad_video_link, values };
  if (link && media.some((m) => m.type === "video")) return { error: POST_ERRORS.one_video, values };
  if (!cat) return { error: POST_ERRORS.category, values };
  if (raw.length < 2) return { error: POST_ERRORS.too_short, values };
  if (raw.length > POST_MAX) return { error: POST_ERRORS.too_long, values };
  const row: Record<string, unknown> = { kind: isPostKind(kind) ? kind : "update", category: cat.category, subcategory: cat.subcategory, body: raw };
  // Photos and videos need the 0023 database update; posts without them work either way.
  if (media.length) row.media = media;
  if (link) row.video_url = link;
  // Friend-only and group posts need the 0018 database update; plain posts work either way.
  if (isAudience(audience) && audience !== "members") row.audience = audience;
  if (isGroupSlug(groupSlug)) {
    const { data: g } = await supabase.from("community_groups").select("id").eq("slug", groupSlug).maybeSingle();
    if (!g) return { error: POST_ERRORS.no_such_group, values };
    row.group_id = g.id;
  }
  if (share.length) row.share_sites = share;
  if (isStorySound(sound) && (media.length || link)) row.story_sound = sound;
  let { data, error } = await supabase.from("feed_posts").insert(row).select("id, status").single();
  // Before the 0068 database update the sound column is missing: post anyway, without the sound.
  if (row.story_sound && error && /story_sound/.test(error.message)) {
    delete row.story_sound;
    ({ data, error } = await supabase.from("feed_posts").insert(row).select("id, status").single());
  }
  // Before the 0060 database update the column is missing: post anyway, on flameph.org only.
  if (share.length && error && /share_sites/.test(error.message)) {
    delete row.share_sites;
    ({ data, error } = await supabase.from("feed_posts").insert(row).select("id, status").single());
  }
  if (error || !data) return { error: POST_ERRORS[postErrorCode(error?.message)], values };
  revalidatePath("/home");
  revalidatePath("/forum", "layout");
  redirect(feedResult(data.status === "held" ? "post-held" : "posted", `post-${data.id}`));
}

/** Change which other FLAME PH sites show your post as a story, or stop showing it there (an empty choice). */
export async function setPostShareSites(fd: FormData) {
  const { supabase } = await requireUser("/home");
  const id = uuid(s(fd.get("post_id"), 40));
  if (!id) redirect("/home");
  const sites = fd.get("stop") === "1" ? [] : cleanShareSites(fd.getAll("share_sites"));
  const { error } = await supabase.rpc("set_post_share_sites", { p_post: id, p_sites: sites });
  revalidatePath(`/posts/${id}`);
  redirect(`/posts/${id}?note=${error ? "share-failed" : sites.length ? "share-saved" : "share-stopped"}`);
}

/** Delete your own post (admins can delete any). Asked twice: the first press only opens the confirmation. */
export async function deletePost(fd: FormData) {
  const { supabase } = await requireUser("/home");
  const id = uuid(s(fd.get("post_id"), 40));
  if (id) {
    // The post's own photos and videos go with it (members can delete only files in their own folder).
    const { data: post } = await supabase.from("feed_posts").select("author_id, media").eq("id", id).maybeSingle();
    const { error } = await supabase.from("feed_posts").delete().eq("id", id);
    const files = !error && post ? parseMedia(JSON.stringify(post.media ?? []), post.author_id as string).map((m) => m.path) : [];
    if (files.length) await supabase.storage.from("media").remove(files);
  }
  revalidatePath("/home");
  revalidatePath("/forum", "layout");
  redirect(feedResult("post-deleted"));
}

/**
 * Comment. The page the member is on refreshes where it is (same address, same scroll) with the new comment, and the
 * form says it was posted. It used to send the member to a new address, which on phones blanked the Home feed (owner,
 * 21 Dec 2026).
 */
export async function addComment(_: FormState, fd: FormData): Promise<FormState> {
  const { supabase } = await requireUser("/home");
  const postId = uuid(s(fd.get("post_id"), 40));
  const body = typeof fd.get("body") === "string" ? (fd.get("body") as string).trim() : "";
  if (!postId) return { error: POST_ERRORS.failed };
  if (!body) return { error: "Please write a comment first.", values: { body } };
  if (body.length > COMMENT_MAX) return { error: POST_ERRORS.too_long, values: { body } };
  const { data, error } = await supabase.from("feed_comments").insert({ post_id: postId, body }).select("status").single();
  if (error) return { error: POST_ERRORS[postErrorCode(error.message)], values: { body } };
  revalidatePath("/home");
  revalidatePath(`/posts/${postId}`);
  const here = back(fd).split(/[?#]/)[0];
  if (here !== "/home") revalidatePath(here);
  // A reply that promises returns or recruits is held for a moderator (0026), like other held replies (0019).
  return { done: data?.status === "hidden" ? "comment-held" : "commented", at: Date.now() };
}

export async function deleteComment(fd: FormData) {
  const { supabase } = await requireUser("/home");
  const id = uuid(s(fd.get("comment_id"), 40));
  const postId = uuid(s(fd.get("post_id"), 40));
  if (id) await supabase.from("feed_comments").delete().eq("id", id);
  if (postId) revalidatePath(`/posts/${postId}`);
  redirect(withFocus(back(fd), postId ? `post-${postId}` : "feed-stream"));
}

/** Save the member's reaction on a post: a kind, or null to take it back. True when the database took it. */
async function writeReaction(postId: string, kind: ReactionKind | null): Promise<boolean> {
  const { supabase, user } = await requireUser("/home");
  if (!kind) {
    const { error } = await supabase.from("feed_reactions").delete().eq("post_id", postId).eq("user_id", user.id);
    return !error;
  }
  // Change an existing reaction, or add one. (Members may only change the kind, so no upsert.)
  const { data, error } = await supabase.from("feed_reactions").update({ kind }).eq("post_id", postId).eq("user_id", user.id).select("post_id");
  if (error) return false;
  if (data?.length) return true;
  const { error: added } = await supabase.from("feed_reactions").insert({ post_id: postId, user_id: user.id, kind });
  return !added;
}

/**
 * React from the page (owner, 21 Dec 2026: on phones the Home feed went blank and the reaction showed late).
 * The button shows the new reaction at once and this saves it in the background: no reload, no new address, no scroll
 * jump. Returns whether it was saved, so the button can go back if it was not.
 */
export async function saveReaction(postId: string, kind: string | null): Promise<{ ok: boolean }> {
  const id = uuid(typeof postId === "string" ? postId.slice(0, 40) : "");
  const next = kind === null ? null : isReaction(kind) ? kind : undefined;
  if (!id || next === undefined) return { ok: false };
  return { ok: await writeReaction(id, next) };
}

/** React to a post before the page's JavaScript has loaded (a plain form). Pressing your current reaction again takes it back. */
export async function reactToPost(fd: FormData) {
  const postId = uuid(s(fd.get("post_id"), 40));
  const kind = s(fd.get("kind"), 20);
  if (postId && isReaction(kind)) await writeReaction(postId, s(fd.get("current"), 20) === kind ? null : kind);
  else await requireUser("/home");
  redirect(withFocus(back(fd), postId ? `post-${postId}` : "feed-stream"));
}

/**
 * The Share button tells FLAME PH a member shared a post (0061), so the database can give the reward points: 2 to the
 * member who shares, 1 to the author when someone else shares it. One row per member and post, so sharing the same post
 * again adds nothing. Members may only add their own row, for a post they can see. Never shows an error: sharing works
 * the same whether or not this is saved.
 */
export async function recordPostShare(postId: string): Promise<void> {
  const id = uuid(typeof postId === "string" ? postId.slice(0, 40) : "");
  if (!id) return;
  try {
    const { supabase, user } = await requireUser("/home");
    await supabase.from("post_shares").upsert({ post_id: id, user_id: user.id }, { onConflict: "post_id,user_id", ignoreDuplicates: true });
  } catch {
    // Signed out or the table isn't there yet (before 0061): nothing to record.
  }
}
