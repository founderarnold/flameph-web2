"use client";
import { ShareAction } from "@/components/share/ShareAction";
import { withReferrer } from "@/lib/property-referral";
import type { Caption } from "@/lib/share-kit";
import { useReferrer } from "./useReferrer";

/**
 * Share on a property. A partner shares their own link (`tag`). Anyone else who came through a partner's link passes that
 * same link on, so the origin stays in it.
 */
export function RealEstateShare({ path, tag, ...rest }: { path: string; tag: string | null; title: string; captions?: Caption[]; heading?: string; label?: string; className?: string }) {
  const from = useReferrer();
  return <ShareAction path={withReferrer(path, tag ?? from?.code)} {...rest} />;
}
