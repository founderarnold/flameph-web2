"use client";
import "@/lib/story-viewer.js";
import { saveReaction } from "@/app/account/feed-actions";
import { replyToStory } from "@/app/account/message-actions";
import { checkPoints } from "@/components/points/PointsPop";
import type { StoryGroup, StoryItem } from "@/lib/stories";

type Viewer = {
  open(opts: Record<string, unknown>): boolean;
  close(): void;
  isOpen(): boolean;
  seen(id: string): boolean;
  allSeen(ids: string[]): boolean;
};

/** The shared full-screen viewer (src/lib/story-viewer.js, the same file the other FLAME PH sites copy). */
export const storyViewer = (): Viewer | null => (typeof window === "undefined" ? null : ((window as unknown as { FlameStoryViewer?: Viewer }).FlameStoryViewer ?? null));

/**
 * Open stories full screen on flameph.org. Reactions and replies save right here: a reaction is the post's reaction
 * (the same Like, Love or Helpful as in the feed), a reply is a chat message to the member.
 */
export function openStories(groups: StoryGroup[], group: number, item = 0, extra: { onClose?: () => void; onSeen?: (it: StoryItem) => void; say?: string } = {}) {
  const v = storyViewer();
  if (!v) return false;
  return v.open({
    groups, group, item, mode: "flame", signedIn: true, addUrl: "/new-post?story=1#post-photos",
    react: async (it: StoryItem, kind: string | null) => {
      const res = await saveReaction(it.postId, kind).catch(() => ({ ok: false }));
      if (res.ok) {
        // Every story of the same post shares the post's reaction.
        for (const g of groups) for (const x of g.items) if (x.postId === it.postId) x.mine = kind;
        checkPoints();
      }
      return res.ok;
    },
    reply: async (it: StoryItem, text: string) => (await replyToStory(it.postId, text).catch(() => ({ ok: false }))).ok,
    onSeen: extra.onSeen,
    onClose: extra.onClose,
    say: extra.say,
  });
}
