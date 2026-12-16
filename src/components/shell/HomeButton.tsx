"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { FEED } from "@/lib/member-shell";
import { UnseenDot } from "@/components/ui";
import { SEEN_EVENT, hasUnseen, readSeen } from "./feed-seen";
import { scrollBehavior } from "./motion";

/** The words "FLAME PH" (like Facebook's name at the top of its app; owner, 16 Dec 2026), as one labelled Home button. From anywhere it returns to the feed; on the feed it scrolls back to the top. */
export function HomeButton({ latest }: { latest: string | null }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const [unseen, setUnseen] = useState(false);
  useEffect(() => {
    const update = () => setUnseen(hasUnseen(latest, readSeen()));
    update();
    window.addEventListener(SEEN_EVENT, update);
    window.addEventListener("storage", update);
    return () => { window.removeEventListener(SEEN_EVENT, update); window.removeEventListener("storage", update); };
  }, [latest]);
  const onFeed = pathname === FEED;
  return (
    <Link
      href={FEED}
      prefetch={false}
      data-shell="home"
      aria-current={onFeed ? "page" : undefined}
      aria-label={unseen ? "FLAME PH Home, new posts" : "FLAME PH Home"}
      onClick={(e) => {
        if (onFeed && !search.toString()) { e.preventDefault(); window.scrollTo({ top: 0, behavior: scrollBehavior() }); }
      }}
      className="relative inline-flex min-h-11 shrink-0 items-center rounded-xl px-1 font-display text-[21px] font-extrabold tracking-tight text-primary hover:bg-bg-soft min-[360px]:text-2xl"
    >
      <span>FLAME PH</span>
      {unseen && <span className="absolute -right-1.5 top-1.5 leading-none"><UnseenDot label="New posts in your feed" /></span>}
    </Link>
  );
}
