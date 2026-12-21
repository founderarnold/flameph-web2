import "server-only";
import crypto from "node:crypto";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/server";
import { storyPicture } from "@/components/home/HomeStories";
import { sharedKind, previewAllowed, richPostPreview } from "@/lib/share-message";
import type { PostKind } from "@/lib/feed-rules";

// Rich link previews (owner request 22 Dec 2026): when a member shares their OWN post, the link carries a short code (s=)
// signed by the server. Only with that code does the link preview (Messenger, Viber, WhatsApp, Facebook…) and the
// signed-out page show the post's first words, the author's name and the first photo. Links other members share keep the
// kind-only preview, so nobody else can make a member's post show outside FLAME PH.
// The post is read live each time: once it is deleted, hidden, made friends-only or moved to a group, new previews stop
// showing it (a chat app may keep a preview it already fetched).

function key() {
  return process.env.SHARE_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

/** The code for the author's own share link of one post. Empty when the server has no secret. */
export function shareSig(postId: string, authorId: string): string {
  const k = key();
  if (!k) return "";
  return crypto.createHmac("sha256", k).update(`flameph-share-v1:${postId}:${authorId}`).digest("base64url").slice(0, 22);
}

function sigMatches(sig: string, postId: string, authorId: string) {
  const want = shareSig(postId, authorId);
  if (!want || typeof sig !== "string" || sig.length !== want.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want));
}

export type SharedPeek = { kind: PostKind; author: string; title: string; description: string; excerpt: string; picture: string | null; createdAt: string };

type Row = {
  id: string; author_id: string; author_name: string | null; kind: string; body: string; status: string; created_at: string;
  audience?: string | null; group_id?: string | null; author_investor?: boolean | null; media?: unknown; video_url?: string | null;
};

/**
 * What a link preview may show of a post its author shared, or null (no or wrong code, or the post may not be shown).
 * Cached for one request, so the page and its link preview read the post once.
 */
export const loadSharedPeek = cache(async (id: string, sig: string | undefined | null): Promise<SharedPeek | null> => {
  if (!sig || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const admin = createAdminClient();
  if (!admin) return null;
  const { data, error } = await admin.from("feed_posts")
    .select("id, author_id, author_name, kind, body, status, created_at, audience, group_id, author_investor, media, video_url")
    .eq("id", id).maybeSingle();
  if (error || !data) return null;
  const row = data as Row;
  if (!sigMatches(sig, row.id, row.author_id) || !previewAllowed(row)) return null;
  // Only posts of members whose account is active.
  const { data: person } = await admin.from("profiles").select("status").eq("id", row.author_id).maybeSingle();
  if ((person as { status?: string } | null)?.status !== "active") return null;
  const kind = sharedKind(row.kind);
  const author = row.author_name?.trim() || "A FLAME PH member";
  const preview = richPostPreview({ kind, author, body: row.body });
  return { kind, author, ...preview, picture: storyPicture({ author_id: row.author_id, media: row.media as never, video_url: row.video_url ?? null })?.picture ?? null, createdAt: row.created_at };
});
