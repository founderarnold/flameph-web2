import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requestClient, requireUser } from "@/lib/auth";
import { businessCard, isCardKey, mutualFriends } from "@/lib/business-card";
import { relationship, type Relationship } from "@/lib/people";
import { reputation } from "@/lib/records-server";
import { noteText } from "@/lib/people-rules";
import { BusinessCardView, type CardPost } from "@/components/people/BusinessCardView";

export const metadata: Metadata = { title: "Business card", robots: { index: false } };

/**
 * A member's business card (owner ask, 22 Dec 2026): what other members see when they press a photo or name on Friends,
 * Find members, the feed or Messages. Like a Facebook profile header, plus what helps business owners decide to work
 * together: the business, its directory listing and mini-website, FLAME PH badges and points, and what the member does
 * on FLAME PH. Members only. Never contact details: Message, a request for a quote and a group order go through FLAME PH.
 */
export default async function BusinessCardPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ note?: string }> }) {
  const { key } = await params;
  const here = `/card/${encodeURIComponent(key)}`;
  if (!isCardKey(key)) notFound();
  // Speed (22 Dec 2026): the sign-in check and the card are read at the same time (the database still decides what this
  // viewer may see); before, the card waited for the sign-in check.
  const supabase = await requestClient();
  const [{ user }, card] = await Promise.all([requireUser(here), supabase ? businessCard(supabase, key) : Promise.resolve(null)]);
  if (!card || !supabase) notFound();
  const id = card.id;
  const mine = card.is_me || id === user.id;
  const [rel, rep, ageRes, mutual, postsRes, groupsRes] = await Promise.all([
    mine ? Promise.resolve(null as Relationship | null) : relationship(supabase, user.id, id),
    reputation(supabase, id),
    supabase.rpc("badge_age_ok", { uid: id, p_months: 1 }),
    mine ? Promise.resolve(new Map()) : mutualFriends(supabase, [id]),
    // The database decides what this viewer may read (Friends-only posts show only to Friends).
    supabase.from("feed_posts").select("id, kind, body, created_at").eq("author_id", id).eq("status", "published").order("created_at", { ascending: false }).limit(3),
    // Industry and chapter groups only: a member's group chats (0070) are private to their members.
    supabase.from("group_members").select("group_id, community_groups!inner(name, slug, kind)").eq("user_id", id).in("community_groups.kind", ["industry", "chapter"]).limit(6),
  ]);
  const sp = await searchParams;
  const posts = (postsRes.error ? [] : postsRes.data ?? []) as CardPost[];
  const groups = (groupsRes.error ? [] : groupsRes.data ?? []).flatMap((g) => {
    const cg = (Array.isArray(g.community_groups) ? g.community_groups[0] : g.community_groups) as { name: string; slug: string } | null;
    return cg ? [cg] : [];
  });
  const oldEnough = ageRes?.error ? true : ageRes?.data === true;
  return <BusinessCardView card={card} mine={mine} rel={rel} rep={rep} oldEnough={oldEnough} mutual={mutual.get(id) ?? null} posts={posts} groups={groups}
    here={here} note={noteText(sp.note)} />;
}
