import "server-only";
import type { Metadata } from "next";
import { cache } from "react";
import { referrerIn, withReferrer } from "@/lib/property-referral";
import { findReferrer } from "@/lib/property-referral-server";
import { ORG } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/server";

/** Links to share start with www, so they open without a jump from flameph.org to www.flameph.org. */
export const SHARE_ORIGIN = ORG.url.replace(/^https:\/\/flameph\.org$/, "https://www.flameph.org");

const who = cache(async (tag: string) => { const db = createAdminClient(); return db ? findReferrer(db, tag) : null; });

/**
 * The link preview of a real estate page. Facebook opens the address in og:url, so for a partner's link that address keeps
 * the partner's code, and the text says who shared it. Search engines still get the plain address (canonical).
 */
export async function sharedMeta(base: Metadata, path: string, sp: { ref?: unknown; by?: unknown }): Promise<Metadata> {
  const tag = referrerIn(sp);
  const by = tag ? await who(tag).catch(() => null) : null;
  const url = `${SHARE_ORIGIN}${withReferrer(path, by?.code)}`;
  const description = by ? `Shared by ${by.name}, ${by.title}. ${base.description ?? ""}`.trim() : base.description ?? undefined;
  return {
    ...base, metadataBase: new URL(SHARE_ORIGIN), openGraph: { ...base.openGraph, siteName: "FLAME PH", url, description },
    twitter: { card: "summary_large_image", ...(base.openGraph?.title ? { title: base.openGraph.title } : {}), description },
  };
}
