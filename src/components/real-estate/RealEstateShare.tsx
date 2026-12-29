"use client";
import { ShareAction } from "@/components/share/ShareAction";
import { withReferrer } from "@/lib/property-referral";
import type { Caption } from "@/lib/share-kit";
import { useReferrer } from "./useReferrer";

/**
 * Share on a property. A partner shares their own link (`tag`). Anyone else who came through a partner's link passes that
 * same link on, so the origin stays in it. `story`: the property number, to offer "Share to my FLAME PH story".
 */
export function RealEstateShare({ path, tag, story, ...rest }: { path: string; story?: string; tag: string | null; title: string; captions?: Caption[]; heading?: string; label?: string; className?: string }) {
  const from = useReferrer();
  const by = tag ?? from?.code;
  // The partner code is worked out again on the story page; this one only carries another partner's link along.
  return <ShareAction path={withReferrer(path, by)} story={story ? `/new-post?${new URLSearchParams({ story: "1", property: story, ...(by ? { by } : {}) })}` : undefined} {...rest} />;
}
